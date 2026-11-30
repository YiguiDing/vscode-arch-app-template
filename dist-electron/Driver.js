"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Driver = exports.DEFAULT_TIMEOUT = void 0;
// ============================================================
// Constants
// ============================================================
exports.DEFAULT_TIMEOUT = 5000;
// ============================================================
// Driver — generic abstract base class
// ============================================================
/**
 * Abstract base for device drivers that communicate over a Duplex stream
 * (TCP socket, serial port, etc.) using a request/response protocol.
 *
 * @typeParam TArgs  — tuple type describing `buildCommandPacket` parameters.
 *                     `sendCommand` inherits the same signature automatically.
 * @typeParam TResponse — the parsed response type returned by `sendCommand`.
 *
 * Subclasses implement three protocol-specific methods:
 *   - `buildCommandPacket`  — serialise a command into a wire-format Buffer
 *   - `extractPacket`       — find & extract one complete packet from the
 *                              receive buffer (may clear garbage)
 *   - `parseResponsePacket` — deserialise a raw packet into a typed response
 *
 * The base class owns the whole send / receive pipeline:
 *   sendCommand → buildCommandPacket → setTimeout → pending → write
 *   onData → concat → extractPacket → parseResponsePacket → handleResponse → clearTimeout → resolve
 *
 * @example
 * ```typescript
 * class MyDevice extends Driver<[cmd: number, payload?: Buffer], MyResp> {
 *     protected buildCommandPacket(cmd: number, payload?: Buffer): Buffer { ... }
 *     // sendCommand(cmd, payload?) is now fully typed — no casting needed
 * }
 * ```
 */
class Driver {
    // ---- State ----
    stream = null;
    receiveBuffer = Buffer.alloc(0);
    pending = null;
    timeout;
    // Cached listener references so we can remove them on detach
    _onData = null;
    _onClose = null;
    _onError = null;
    // ---- Constructor ----
    /**
     * @param stream   Optional already-connected Duplex.  If omitted the
     *                 subclass manages connection externally and calls
     *                 `attachStream` when ready.
     * @param timeout  Command timeout in ms (default 5000)
     */
    constructor(stream, timeout = exports.DEFAULT_TIMEOUT) {
        this.timeout = timeout;
        if (stream) {
            this.attachStream(stream);
        }
    }
    // ============================================================
    // Stream lifecycle (protected — subclass calls when appropriate)
    // ============================================================
    /**
     * Attach the driver to a connected Duplex stream.
     * Clears any previous connection and receive buffer.
     */
    attachStream(stream) {
        this.detachStream();
        this.receiveBuffer = Buffer.alloc(0);
        this._onData = (chunk) => this._onStreamData(chunk);
        this._onClose = () => this._onStreamClose();
        this._onError = (err) => this._onStreamError(err);
        stream.on('data', this._onData);
        stream.on('close', this._onClose);
        stream.on('error', this._onError);
        this.stream = stream;
    }
    /**
     * Detach from the current stream: remove listeners, reject any pending
     * command, and (if still open) destroy the stream.
     */
    detachStream() {
        // Reject pending before touching the stream so any synchronous
        // side-effects from destroy() don't race with our cleanup.
        this._rejectPending(new Error('Disconnected'));
        if (this.stream) {
            const s = this.stream;
            this.stream = null;
            if (this._onData)
                s.removeListener('data', this._onData);
            if (this._onClose)
                s.removeListener('close', this._onClose);
            if (this._onError)
                s.removeListener('error', this._onError);
            if (!s.destroyed) {
                s.destroy();
            }
        }
    }
    // ============================================================
    // Core pipeline — send a command and wait for the response
    // ============================================================
    /**
     * Send a command and wait for a matching response.
     *
     * Calls `buildCommandPacket(...args)` to serialise, then writes the packet,
     * starts a timeout timer, and returns a Promise that resolves when
     * `handleResponse` fires or rejects on timeout / write error.
     *
     * Only one command may be in-flight at a time.
     */
    sendCommand(...args) {
        return new Promise((resolve, reject) => {
            if (!this.stream || this.stream.destroyed) {
                return reject(new Error('Not connected'));
            }
            if (this.pending) {
                return reject(new Error('Command already in progress'));
            }
            const packet = this.buildCommandPacket(...args);
            const timer = setTimeout(() => {
                this.pending = null;
                reject(new Error(`Command timeout (${this.timeout}ms)`));
            }, this.timeout);
            this.pending = { resolve, reject, timer };
            this.stream.write(packet, (err) => {
                if (err) {
                    clearTimeout(timer);
                    this.pending = null;
                    reject(err);
                }
            });
        });
    }
    // ============================================================
    // Receive pipeline
    // ============================================================
    /** Called on each 'data' event — appends chunk and attempts extraction */
    _onStreamData(chunk) {
        this.receiveBuffer = Buffer.concat([this.receiveBuffer, chunk]);
        this._tryExtractLoop();
    }
    /**
     * Core extraction loop.
     *
     *   1. extractPacket() — find & carve out one raw packet
     *   2. parseResponsePacket() — deserialise
     *   3. handleResponse() — deliver to the pending promise
     *
     * On parse failure the offending header byte is skipped (not the whole
     * packet) so the loop can re-sync on the next valid marker.
     */
    _tryExtractLoop() {
        // eslint-disable-next-line no-constant-condition
        while (true) {
            const result = this.extractPacket();
            if (!result)
                break; // need more data (or garbage was cleared)
            const { packet, consumed } = result;
            try {
                const response = this.parseResponsePacket(packet);
                // Success — consume the bytes we were told to
                this.receiveBuffer = this.receiveBuffer.subarray(consumed);
                this.handleResponse(response);
            }
            catch (err) {
                // Bad packet — skip ONE byte (the false header) and retry.
                // We do NOT consume `consumed` bytes because the rest of the
                // "packet" may contain valid data once we re-sync.
                this.receiveBuffer = this.receiveBuffer.subarray(1);
                if (this.pending) {
                    this._rejectPending(err);
                }
            }
        }
    }
    /**
     * Deliver a parsed response to the pending command (if any).
     * Override in subclass to additionally handle unsolicited / async messages.
     */
    handleResponse(response) {
        if (this.pending) {
            clearTimeout(this.pending.timer);
            const p = this.pending;
            this.pending = null;
            p.resolve(response);
        }
    }
    // ---- Stream event handlers ----
    _onStreamClose() {
        this._rejectPending(new Error('Connection closed'));
        this.stream = null;
    }
    _onStreamError(err) {
        this._rejectPending(err);
    }
    _rejectPending(err) {
        if (this.pending) {
            clearTimeout(this.pending.timer);
            const p = this.pending;
            this.pending = null;
            p.reject(err);
        }
    }
    // ============================================================
    // Public helpers
    // ============================================================
    /** Whether the underlying stream is connected and not destroyed */
    isConnected() {
        return this.stream !== null && !this.stream.destroyed;
    }
    /** Disconnect from the device (detach + destroy stream) */
    disconnect() {
        this.detachStream();
    }
    /**
     * Raw send — write arbitrary data without waiting for a response.
     * Useful for fire-and-forget commands or debugging.
     */
    send(data) {
        return new Promise((resolve, reject) => {
            if (!this.stream || this.stream.destroyed) {
                return reject(new Error('Not connected'));
            }
            const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
            this.stream.write(buf, (err) => {
                if (err)
                    return reject(err);
                resolve();
            });
        });
    }
}
exports.Driver = Driver;
exports.default = Driver;
