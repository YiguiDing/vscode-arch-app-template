"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.G1Camera = exports.ZoomDirection = exports.ColorMode = exports.QuickCmd = exports.PARAM_DEFS = exports.G1ProtocolError = exports.ParamType = exports.DEFAULT_TIMEOUT = exports.DEFAULT_PORT = exports.ERROR_CODE_TEXT = exports.RW_SET = exports.RW_GET = exports.TYPE_QUICK = exports.TYPE_DEVICE_INFO = exports.HEADER_RESPONSE = exports.HEADER_COMMAND = void 0;
exports.crc8 = crc8;
const net = __importStar(require("net"));
const Driver_1 = require("./Driver");
// ============================================================
// G1 Protocol Constants
// ============================================================
exports.HEADER_COMMAND = 0xAA;
exports.HEADER_RESPONSE = 0x55;
const TYPE_CONFIG = 0x07;
/** 命令字0: 设备信息 (协议 2.3.1) */
exports.TYPE_DEVICE_INFO = 0x00;
/** 命令字0: 快捷操作 (协议 2.3.2) */
exports.TYPE_QUICK = 0x01;
exports.RW_GET = 0x00;
exports.RW_SET = 0x01;
/** 相机错误码说明（协议 2.2.1） */
exports.ERROR_CODE_TEXT = {
    0x00: '无错误',
    0x01: '没有0xaa头字节',
    0x02: '相机不支持该命令/参数',
    0x03: '输入参数不等于计算总字节数',
    0x04: '校验错误',
    0xff: '忽略这条指令',
};
const CRC_POLY = 0xD5;
exports.DEFAULT_PORT = 8888;
exports.DEFAULT_TIMEOUT = 5000;
// ============================================================
// G1 Protocol Types
// ============================================================
var ParamType;
(function (ParamType) {
    ParamType["Int"] = "int";
    ParamType["String"] = "string";
})(ParamType || (exports.ParamType = ParamType = {}));
/** 相机返回非 0 错误码时抛出的协议错误 */
class G1ProtocolError extends Error {
    errorCode;
    cmdWord;
    constructor(
    /** 相机错误码（见 ERROR_CODE_TEXT） */
    errorCode, 
    /** 命令字（错误回复为 0xff） */
    cmdWord, message) {
        super(message);
        this.errorCode = errorCode;
        this.cmdWord = cmdWord;
        this.name = 'G1ProtocolError';
    }
    /** 该错误是否表示相机固件不支持此命令/参数 */
    get unsupported() {
        return this.errorCode === 0x02 || this.errorCode === 0x03 || this.errorCode === 0xff;
    }
    /** 人类可读的错误码说明 */
    get errorText() {
        return exports.ERROR_CODE_TEXT[this.errorCode] ?? `未知错误码 0x${this.errorCode.toString(16)}`;
    }
}
exports.G1ProtocolError = G1ProtocolError;
// ============================================================
// CRC-8 Checksum  (poly = 0xD5)
// ============================================================
function crc8(data) {
    let crc = 0x00;
    const bytes = Buffer.isBuffer(data) ? [...data] : data;
    for (const b of bytes) {
        crc ^= b;
        for (let i = 0; i < 8; i++) {
            if (crc & 0x80) {
                crc = ((crc << 1) ^ CRC_POLY) & 0xFF;
            }
            else {
                crc = (crc << 1) & 0xFF;
            }
        }
    }
    return crc;
}
// ============================================================
// Parameter Definitions Table
// ============================================================
exports.PARAM_DEFS = {
    // ---- 照片参数 ----
    0x00: { id: 0x00, name: 'imageSize', type: ParamType.Int, values: { 0: '20M', 1: '13M', 2: '12M', 3: '10M', 4: '8M', 5: '5M', 6: '3M', 7: '2M' }, defaultValue: 2 },
    0x01: { id: 0x01, name: 'photoDelayTimer', type: ParamType.Int, values: { 0: 'OFF', 1: '3S', 2: '5S', 3: '7S' }, defaultValue: 0 },
    0x02: { id: 0x02, name: 'photoLDC', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x03: { id: 0x03, name: 'photoTimeLapseInterval', type: ParamType.Int, values: { 0: 'OFF', 1: '1S', 2: '2S', 3: '3S', 4: '4S', 5: '5S', 6: '6S', 7: '7S', 8: '8S', 9: '10S', 10: '13S', 11: '15S', 12: '20S', 13: '25S', 14: '30S', 15: '40S', 16: '60S' }, defaultValue: 0 },
    0x04: { id: 0x04, name: 'timeLapsePhotoShootingTime', type: ParamType.Int, values: { 0: 'Unlimited', 1: '1MIN', 2: '3MIN', 3: '5MIN', 4: '10MIN', 5: '20MIN', 6: '30MIN', 7: '1H', 8: '2H', 9: '3H', 10: '5H' }, defaultValue: 0 },
    0x05: { id: 0x05, name: 'stillStampMode', type: ParamType.Int, values: { 0: 'OFF', 1: 'DATE', 2: 'DATETIME' }, defaultValue: 0 },
    0x3F: { id: 0x3F, name: 'capRotation', type: ParamType.Int },
    // ---- 录像参数 ----
    0x07: { id: 0x07, name: 'videoSize', type: ParamType.Int, values: { 0: '4K', 1: '2.7K', 2: '1440P', 3: '1080P', 4: '720P' }, defaultValue: 0 },
    0x08: { id: 0x08, name: 'frameRate', type: ParamType.Int, values: { 0: '24fps', 1: '25fps', 2: '30fps', 3: '48fps', 4: '50fps', 5: '60fps', 6: '120fps', 7: '240fps' }, defaultValue: 2 },
    0x09: { id: 0x09, name: 'slowMotionMode', type: ParamType.Int, values: { 0: 'OFF', 1: '2x slow', 2: '4x slow', 3: '8x slow' }, defaultValue: 0 },
    0x0A: { id: 0x0A, name: 'videoFastMotion', type: ParamType.Int, values: { 0: 'OFF', 1: '2X', 2: '5X', 3: '10X', 4: '15X', 5: '30X' }, defaultValue: 0 },
    0x0B: { id: 0x0B, name: 'videoTimeLapseInterval', type: ParamType.Int, values: { 0: 'OFF', 1: '1S', 2: '2S', 3: '3S', 4: '4S', 5: '5S', 6: '6S', 7: '7S', 8: '8S', 9: '10S', 10: '13S', 11: '15S', 12: '20S', 13: '25S', 14: '30S', 15: '40S', 16: '60S' }, defaultValue: 0 },
    0x0C: { id: 0x0C, name: 'timeLapseVideoShootingTime', type: ParamType.Int, values: { 0: 'Unlimited', 1: '1MIN', 2: '3MIN', 3: '5MIN', 4: '10MIN', 5: '20MIN', 6: '30MIN', 7: '1H', 8: '2H', 9: '3H', 10: '5H' }, defaultValue: 0 },
    0x0D: { id: 0x0D, name: 'preRec', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x0E: { id: 0x0E, name: 'videoImageStabilization', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x10: { id: 0x10, name: 'videoQuality', type: ParamType.Int, values: { 0: 'Superfine', 1: 'Fine', 2: 'Normal' }, defaultValue: 2 },
    0x11: { id: 0x11, name: 'rotation', type: ParamType.Int, values: { 0: 'Normal', 1: 'Vertical', 2: 'Level', 3: '270°' }, defaultValue: 0 },
    0x13: { id: 0x13, name: 'ldc', type: ParamType.Int },
    0x14: { id: 0x14, name: 'metering', type: ParamType.Int, values: { 0: 'Center', 1: 'Multi', 2: 'Spot' }, defaultValue: 1 },
    0x15: { id: 0x15, name: 'seamless', type: ParamType.Int, values: { 0: 'Unlimited', 1: '1MIN', 2: '3MIN', 3: '5MIN' }, defaultValue: 0 },
    0x16: { id: 0x16, name: 'cyclicRec', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x17: { id: 0x17, name: 'recVol', type: ParamType.Int, values: { 0: 'Mute', 1: 'Low', 2: 'Middle', 3: 'High' }, defaultValue: 2 },
    0x18: { id: 0x18, name: 'videoStampMode', type: ParamType.Int, values: { 0: 'OFF', 1: 'DATE', 2: 'DATETIME' }, defaultValue: 0 },
    0x19: { id: 0x19, name: 'videoFileFormat', type: ParamType.Int, values: { 1: 'MOV', 2: 'MP4' }, defaultValue: 1 },
    0x1A: { id: 0x1A, name: 'videoVFI', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    // ---- 系统设置 ----
    0x1B: { id: 0x1B, name: 'screenSaverTime', type: ParamType.Int, values: { 0: 'OFF', 1: '1MIN', 2: '3MIN', 3: '5MIN' }, defaultValue: 0 },
    0x1C: { id: 0x1C, name: 'sleepTime', type: ParamType.Int, values: { 0: 'OFF', 1: '1MIN', 2: '3MIN', 3: '5MIN', 4: '10MIN', 5: '15MIN' }, defaultValue: 0 },
    0x1D: { id: 0x1D, name: 'autoRecording', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x1F: { id: 0x1F, name: 'lightFreq', type: ParamType.Int, values: { 0: 'OFF', 1: '50HZ', 2: '60HZ' }, defaultValue: 0 },
    0x20: { id: 0x20, name: 'beepSound', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x21: { id: 0x21, name: 'volume', type: ParamType.Int, values: { 0: 'OFF', 1: '1', 2: '2', 3: '3' }, defaultValue: 2 },
    0x22: { id: 0x22, name: 'soundChoice', type: ParamType.Int, values: { 0: 'BEEP', 1: 'SPEAKER' }, defaultValue: 0 },
    0x23: { id: 0x23, name: 'audioCodec', type: ParamType.Int, values: { 0: 'Internal', 1: 'External' }, defaultValue: 0 },
    0x24: { id: 0x24, name: 'switchSecondAudio', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x25: { id: 0x25, name: 'autoOpenWifi', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x26: { id: 0x26, name: 'wifiFrequencyBand', type: ParamType.Int, values: { 0: '2.4G', 1: '5G' }, defaultValue: 1 },
    0x27: { id: 0x27, name: 'fillLightA', type: ParamType.Int, values: { 0: 'Close', 1: 'Open' }, defaultValue: 0 },
    0x28: { id: 0x28, name: 'fillLightB', type: ParamType.Int, values: { 0: 'Auto', 1: 'Close', 2: 'Open' }, defaultValue: 0 },
    0x29: { id: 0x29, name: 'irCut', type: ParamType.Int },
    0x31: { id: 0x31, name: 'usbMode', type: ParamType.Int, values: { 0: 'USB', 1: 'PCCAM' }, defaultValue: 0 },
    0x32: { id: 0x32, name: 'autoWifiRec', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x33: { id: 0x33, name: 'hdmiSize', type: ParamType.Int, values: { 0: 'AUTO', 1: '3840x2160P_30HZ', 2: '1920x1080P_60HZ', 3: '1920x1080P_30HZ', 4: '1280x720P_60HZ' }, defaultValue: 0 },
    0x34: { id: 0x34, name: 'uvcBitrate', type: ParamType.Int, defaultValue: 20 },
    0x35: { id: 0x35, name: 'usbAutoPWROn', type: ParamType.Int, values: { 0: 'Close', 1: 'Open' }, defaultValue: 1 },
    0x36: { id: 0x36, name: 'invertMode', type: ParamType.Int, values: { 0: 'OFF', 1: 'ON' }, defaultValue: 0 },
    0x37: { id: 0x37, name: 'wifiAutoClose', type: ParamType.Int, values: { 0: 'OFF', 1: '1MIN', 2: '2MIN', 3: '3MIN' }, defaultValue: 0 },
    0x38: { id: 0x38, name: 'wifiMode', type: ParamType.Int, values: { 0: 'AP', 1: 'STA' }, defaultValue: 0 },
    0x39: { id: 0x39, name: 'iqStamp', type: ParamType.Int, values: { 0: 'CLOSE', 1: 'OPEN' }, defaultValue: 0 },
    0x3A: { id: 0x3A, name: 'staticIP', type: ParamType.Int, values: { 0: 'Dynamic', 1: 'Static' }, defaultValue: 1 },
    0x3B: { id: 0x3B, name: 'portNumber', type: ParamType.Int, byteCount: 2 },
    // ---- 字符串参数 ----
    0x7F: { id: 0x7F, name: 'wifiSSID', type: ParamType.String },
    0x80: { id: 0x80, name: 'wifiPassword', type: ParamType.String },
    0x81: { id: 0x81, name: 'customWifiSSID', type: ParamType.String },
    0x82: { id: 0x82, name: 'customWifiPassword', type: ParamType.String },
    0x83: { id: 0x83, name: 'netIp', type: ParamType.String },
    0x84: { id: 0x84, name: 'netGateway', type: ParamType.String },
    0x85: { id: 0x85, name: 'cameraTime', type: ParamType.String },
};
// ============================================================
// Quick-Command Definitions (协议 2.3.2 快捷操作)
// ============================================================
/**
 * 快捷指令 ID — 命令字0 = 0x01，参数1 = 指令 ID
 * 包格式: [0xAA][len][0x01][cmdId][subParam?][CRC] (len 为 5 或 6)
 */
var QuickCmd;
(function (QuickCmd) {
    /**
     * 切换模式 — 仅出现在协议 6.0 校验码示例 (aa 05 01 01 21)，
     * 2.3.2 表格未列出，使用时请与相机实际行为核对。
     */
    QuickCmd[QuickCmd["SwitchMode"] = 1] = "SwitchMode";
    /** 开/关 WiFi（关闭 WiFi 时连接会断开） */
    QuickCmd[QuickCmd["ToggleWifi"] = 3] = "ToggleWifi";
    /** 快捷拍照 — 不管在哪种模式下都执行拍照 */
    QuickCmd[QuickCmd["Capture"] = 4] = "Capture";
    /** 快捷录像 — 不管在哪种模式下都执行录像 */
    QuickCmd[QuickCmd["Record"] = 5] = "Record";
    /** 格式化存储卡 */
    QuickCmd[QuickCmd["FormatSD"] = 6] = "FormatSD";
    /** 彩色/黑白模式 — 需要子参数 (ColorMode) */
    QuickCmd[QuickCmd["ColorMode"] = 7] = "ColorMode";
    /** 相机陀螺仪校准 */
    QuickCmd[QuickCmd["GyroCalib"] = 8] = "GyroCalib";
    /** 设备重启 — 重启后 TCP 连接会断开 */
    QuickCmd[QuickCmd["Reboot"] = 9] = "Reboot";
    /** 放大/缩小倍率 — 需要子参数 (ZoomDirection) */
    QuickCmd[QuickCmd["Zoom"] = 10] = "Zoom";
})(QuickCmd || (exports.QuickCmd = QuickCmd = {}));
/** ColorMode 快捷指令 (0x07) 的子参数 */
var ColorMode;
(function (ColorMode) {
    /** 彩色模式 */
    ColorMode[ColorMode["Color"] = 1] = "Color";
    /** 黑白模式 */
    ColorMode[ColorMode["Bw"] = 2] = "Bw";
})(ColorMode || (exports.ColorMode = ColorMode = {}));
/** Zoom 快捷指令 (0x0A) 的子参数 */
var ZoomDirection;
(function (ZoomDirection) {
    /** 放大倍率 */
    ZoomDirection[ZoomDirection["In"] = 1] = "In";
    /** 缩小倍率 */
    ZoomDirection[ZoomDirection["Out"] = 2] = "Out";
})(ZoomDirection || (exports.ZoomDirection = ZoomDirection = {}));
// ============================================================
// G1Camera Class — extends generic Driver for G1-camera protocol
// ============================================================
class G1Camera extends Driver_1.Driver {
    host = '';
    port = exports.DEFAULT_PORT;
    constructor(timeout = exports.DEFAULT_TIMEOUT) {
        super(undefined, timeout);
    }
    // ---- Connection ----
    /**
     * 连接到 G1 相机
     * @param host 相机 IP 地址
     * @param port 相机端口，默认 8888
     */
    connect(host, port = exports.DEFAULT_PORT) {
        return new Promise((resolve, reject) => {
            // Detach any previous connection
            this.detachStream();
            this.host = host;
            this.port = port;
            const sock = new net.Socket();
            const onError = (err) => {
                sock.removeListener('connect', onConnect);
                reject(err);
            };
            const onConnect = () => {
                sock.removeListener('error', onError);
                this.attachStream(sock);
                resolve();
            };
            sock.once('error', onError);
            sock.once('connect', onConnect);
            sock.connect(port, host);
        });
    }
    // ============================================================
    // Static helpers — usable without an instance (e.g. selfTest)
    // ============================================================
    /**
     * Build a G1 command packet.
     * @param cmdWord 命令字0 — 默认 0x07 (UI 参数获取/设置)，快捷操作为 0x01
     */
    static buildCommandPacket(paramId, rw, data, cmdWord = TYPE_CONFIG) {
        const dataLen = data ? data.length : 0;
        const totalLen = 5 + dataLen + 1; // header(1)+len(1)+type(1)+rw(1)+paramId(1) + data + checksum(1)
        const header = Buffer.from([exports.HEADER_COMMAND, totalLen, cmdWord, rw, paramId]);
        const beforeCrc = data ? Buffer.concat([header, data]) : header;
        const c = crc8(beforeCrc);
        return Buffer.concat([beforeCrc, Buffer.from([c])]);
    }
    /**
     * Build a device-info request packet (协议 2.3.1).
     * Layout: [0xAA][len][0x00][param][subParam?][CRC]
     * 例：获取协议版本号 → aa 05 00 02 80
     */
    static buildDeviceInfoPacket(param, subParam) {
        const bytes = [exports.HEADER_COMMAND, 0, exports.TYPE_DEVICE_INFO, param];
        if (subParam !== undefined) {
            bytes.push(subParam);
        }
        bytes[1] = bytes.length + 1; // 包含校验位
        const beforeCrc = Buffer.from(bytes);
        return Buffer.concat([beforeCrc, Buffer.from([crc8(beforeCrc)])]);
    }
    /**
     * Build a G1 quick-command packet (协议 2.3.2 快捷操作).
     * Layout: [0xAA][len][0x01][cmdId][subParam?][CRC] — len 为 5 (无子参数) 或 6.
     */
    static buildQuickCommandPacket(cmdId, subParam) {
        const bytes = [exports.HEADER_COMMAND, 0, exports.TYPE_QUICK, cmdId];
        if (subParam !== undefined) {
            bytes.push(subParam);
        }
        bytes[1] = bytes.length + 1; // total length includes the checksum byte
        const beforeCrc = Buffer.from(bytes);
        const c = crc8(beforeCrc);
        return Buffer.concat([beforeCrc, Buffer.from([c])]);
    }
    /** Parse a raw G1 response packet.  Throws on any format / CRC failure. */
    static parseResponsePacket(packet) {
        if (packet.length < 2) {
            throw new Error('Response packet too short');
        }
        const header = packet[0];
        if (header !== exports.HEADER_RESPONSE) {
            throw new Error(`Invalid response header: 0x${header.toString(16)}`);
        }
        const len = packet[1];
        if (packet.length < len) {
            throw new Error(`Incomplete response: expected ${len} bytes, got ${packet.length}`);
        }
        // CRC-8 over all bytes except the checksum itself
        const expectedCrc = crc8(packet.subarray(0, len - 1));
        if (expectedCrc !== packet[len - 1]) {
            throw new Error(`CRC mismatch: expected 0x${expectedCrc.toString(16).padStart(2, '0')}, ` +
                `got 0x${packet[len - 1].toString(16).padStart(2, '0')}`);
        }
        const cmdWord = packet[2];
        const errorCode = packet[3];
        const dataType = packet.length > 4 ? packet[4] : 0;
        const data = packet.subarray(5, len - 1); // 参数数据（跳过数据类型字节）
        return { cmdWord, errorCode, dataType, data, rw: errorCode, status: dataType };
    }
    // ============================================================
    // Driver abstract method implementations (delegate to statics)
    // ============================================================
    buildCommandPacket(paramId, rw, data, cmdWord) {
        if (cmdWord === exports.TYPE_QUICK) {
            // 快捷操作: paramId = 指令 ID, data[0] = 可选子参数
            const sub = data && data.length > 0 ? data[0] : undefined;
            return G1Camera.buildQuickCommandPacket(paramId, sub);
        }
        if (cmdWord === exports.TYPE_DEVICE_INFO) {
            // 设备信息: paramId = 参数, data[0] = 可选子参数
            const sub = data && data.length > 0 ? data[0] : undefined;
            return G1Camera.buildDeviceInfoPacket(paramId, sub);
        }
        return G1Camera.buildCommandPacket(paramId, rw, data, cmdWord);
    }
    parseResponsePacket(packet) {
        return G1Camera.parseResponsePacket(packet);
    }
    /**
     * Extract one complete G1 response packet from the receive buffer.
     *
     * G1 packets start with header 0x55, byte 1 is total length.
     * Garbage before the header is silently skipped.
     * If no header is found at all the entire buffer is cleared.
     */
    extractPacket() {
        const buf = this.receiveBuffer;
        if (buf.length < 2)
            return null;
        const headerIdx = buf.indexOf(exports.HEADER_RESPONSE);
        if (headerIdx === -1) {
            // No valid start marker — clear everything
            this.receiveBuffer = Buffer.alloc(0);
            return null;
        }
        const len = buf[headerIdx + 1];
        if (buf.length < headerIdx + len)
            return null; // incomplete packet
        const packet = buf.subarray(headerIdx, headerIdx + len);
        return { packet, consumed: headerIdx + len };
    }
    // ============================================================
    // High-level Param API
    // ============================================================
    /**
     * 读取参数值
     * @param paramId 参数 ID
     * @returns 整数值或字符串
     */
    async getParam(paramId) {
        const def = exports.PARAM_DEFS[paramId];
        if (!def)
            throw new Error(`Unknown param ID: 0x${paramId.toString(16).toUpperCase()}`);
        const resp = await this.sendCommand(paramId, exports.RW_GET);
        if (resp.errorCode !== 0x00) {
            throw new G1ProtocolError(resp.errorCode, resp.cmdWord, `GET param 0x${paramId.toString(16).toUpperCase()} failed: ` +
                `error code 0x${resp.errorCode.toString(16)} (${exports.ERROR_CODE_TEXT[resp.errorCode] ?? '未知'})`);
        }
        if (def.type === ParamType.String) {
            return resp.data.toString('ascii');
        }
        // Int type — 参数数据以字节 0 开始（dataType 已被剔除）
        // 部分参数（如 0x00 照片分辨率）先返回全部可设值，当前值在最后一个字节
        if (def.byteCount === 2) {
            return resp.data.length >= 2 ? resp.data.readUInt16LE(0) : 0;
        }
        return resp.data.length > 0 ? resp.data[resp.data.length - 1] : 0;
    }
    /**
     * 设置参数值
     * @param paramId 参数 ID
     * @param value 整数值或字符串
     */
    async setParam(paramId, value) {
        const def = exports.PARAM_DEFS[paramId];
        if (!def)
            throw new Error(`Unknown param ID: 0x${paramId.toString(16).toUpperCase()}`);
        let data;
        if (def.type === ParamType.String) {
            data = Buffer.from(String(value), 'ascii');
        }
        else {
            const num = Number(value);
            if (def.byteCount === 2) {
                data = Buffer.alloc(2);
                data.writeUInt16LE(num, 0);
            }
            else {
                data = Buffer.from([num]);
            }
        }
        const resp = await this.sendCommand(paramId, exports.RW_SET, data);
        if (resp.errorCode !== 0x00) {
            throw new G1ProtocolError(resp.errorCode, resp.cmdWord, `SET param 0x${paramId.toString(16).toUpperCase()} failed: ` +
                `error code 0x${resp.errorCode.toString(16)} (${exports.ERROR_CODE_TEXT[resp.errorCode] ?? '未知'})`);
        }
    }
    /**
     * 原始 GET 请求 — 不依赖 PARAM_DEFS，用于探测/诊断相机支持哪些参数 ID。
     * 不检查错误码，直接返回解析结果。
     */
    async getParamRaw(paramId) {
        return this.sendCommand(paramId, exports.RW_GET);
    }
    /**
     * 获取协议版本号（设备信息命令 0x00/0x02），如 "G1F02.3.0"
     */
    async getProtocolVersion() {
        const resp = await this.sendCommand(0x02, 0x00, undefined, exports.TYPE_DEVICE_INFO);
        if (resp.errorCode !== 0x00) {
            throw new G1ProtocolError(resp.errorCode, resp.cmdWord, `获取协议版本号失败: ${exports.ERROR_CODE_TEXT[resp.errorCode] ?? '未知'}`);
        }
        return resp.data.toString('ascii');
    }
    /**
     * 获取相机版本号（设备信息命令 0x00/0x01）
     */
    async getCameraVersion() {
        const resp = await this.sendCommand(0x01, 0x00, undefined, exports.TYPE_DEVICE_INFO);
        if (resp.errorCode !== 0x00) {
            throw new G1ProtocolError(resp.errorCode, resp.cmdWord, `获取相机版本号失败: ${exports.ERROR_CODE_TEXT[resp.errorCode] ?? '未知'}`);
        }
        return resp.data.toString('ascii');
    }
    // ============================================================
    // High-level Named API — 照片参数
    // ============================================================
    async getImageSize() { return this.getParam(0x00); }
    async setImageSize(value) { return this.setParam(0x00, value); }
    async getPhotoDelayTimer() { return this.getParam(0x01); }
    async setPhotoDelayTimer(value) { return this.setParam(0x01, value); }
    async getPhotoLDC() { return this.getParam(0x02); }
    async setPhotoLDC(value) { return this.setParam(0x02, value); }
    async getPhotoTimeLapseInterval() { return this.getParam(0x03); }
    async setPhotoTimeLapseInterval(value) { return this.setParam(0x03, value); }
    async getTimeLapsePhotoShootingTime() { return this.getParam(0x04); }
    async setTimeLapsePhotoShootingTime(value) { return this.setParam(0x04, value); }
    async getStillStampMode() { return this.getParam(0x05); }
    async setStillStampMode(value) { return this.setParam(0x05, value); }
    async getCapRotation() { return this.getParam(0x3F); }
    async setCapRotation(value) { return this.setParam(0x3F, value); }
    // ---- 录像参数 ----
    async getVideoSize() { return this.getParam(0x07); }
    async setVideoSize(value) { return this.setParam(0x07, value); }
    async getFrameRate() { return this.getParam(0x08); }
    async setFrameRate(value) { return this.setParam(0x08, value); }
    async getSlowMotionMode() { return this.getParam(0x09); }
    async setSlowMotionMode(value) { return this.setParam(0x09, value); }
    async getVideoFastMotion() { return this.getParam(0x0A); }
    async setVideoFastMotion(value) { return this.setParam(0x0A, value); }
    async getVideoTimeLapseInterval() { return this.getParam(0x0B); }
    async setVideoTimeLapseInterval(value) { return this.setParam(0x0B, value); }
    async getTimeLapseVideoShootingTime() { return this.getParam(0x0C); }
    async setTimeLapseVideoShootingTime(value) { return this.setParam(0x0C, value); }
    async getPreRec() { return this.getParam(0x0D); }
    async setPreRec(value) { return this.setParam(0x0D, value); }
    async getVideoImageStabilization() { return this.getParam(0x0E); }
    async setVideoImageStabilization(value) { return this.setParam(0x0E, value); }
    async getVideoQuality() { return this.getParam(0x10); }
    async setVideoQuality(value) { return this.setParam(0x10, value); }
    async getRotation() { return this.getParam(0x11); }
    async setRotation(value) { return this.setParam(0x11, value); }
    async getLdc() { return this.getParam(0x13); }
    async setLdc(value) { return this.setParam(0x13, value); }
    async getMetering() { return this.getParam(0x14); }
    async setMetering(value) { return this.setParam(0x14, value); }
    async getSeamless() { return this.getParam(0x15); }
    async setSeamless(value) { return this.setParam(0x15, value); }
    async getCyclicRec() { return this.getParam(0x16); }
    async setCyclicRec(value) { return this.setParam(0x16, value); }
    async getRecVol() { return this.getParam(0x17); }
    async setRecVol(value) { return this.setParam(0x17, value); }
    async getVideoStampMode() { return this.getParam(0x18); }
    async setVideoStampMode(value) { return this.setParam(0x18, value); }
    async getVideoFileFormat() { return this.getParam(0x19); }
    async setVideoFileFormat(value) { return this.setParam(0x19, value); }
    async getVideoVFI() { return this.getParam(0x1A); }
    async setVideoVFI(value) { return this.setParam(0x1A, value); }
    // ---- 系统设置 ----
    async getScreenSaverTime() { return this.getParam(0x1B); }
    async setScreenSaverTime(value) { return this.setParam(0x1B, value); }
    async getSleepTime() { return this.getParam(0x1C); }
    async setSleepTime(value) { return this.setParam(0x1C, value); }
    async getAutoRecording() { return this.getParam(0x1D); }
    async setAutoRecording(value) { return this.setParam(0x1D, value); }
    async getLightFreq() { return this.getParam(0x1F); }
    async setLightFreq(value) { return this.setParam(0x1F, value); }
    async getBeepSound() { return this.getParam(0x20); }
    async setBeepSound(value) { return this.setParam(0x20, value); }
    async getVolume() { return this.getParam(0x21); }
    async setVolume(value) { return this.setParam(0x21, value); }
    async getSoundChoice() { return this.getParam(0x22); }
    async setSoundChoice(value) { return this.setParam(0x22, value); }
    async getAudioCodec() { return this.getParam(0x23); }
    async setAudioCodec(value) { return this.setParam(0x23, value); }
    async getSwitchSecondAudio() { return this.getParam(0x24); }
    async setSwitchSecondAudio(value) { return this.setParam(0x24, value); }
    async getAutoOpenWifi() { return this.getParam(0x25); }
    async setAutoOpenWifi(value) { return this.setParam(0x25, value); }
    async getWifiFrequencyBand() { return this.getParam(0x26); }
    async setWifiFrequencyBand(value) { return this.setParam(0x26, value); }
    async getFillLightA() { return this.getParam(0x27); }
    async setFillLightA(value) { return this.setParam(0x27, value); }
    async getFillLightB() { return this.getParam(0x28); }
    async setFillLightB(value) { return this.setParam(0x28, value); }
    async getIrCut() { return this.getParam(0x29); }
    async setIrCut(value) { return this.setParam(0x29, value); }
    async getUsbMode() { return this.getParam(0x31); }
    async setUsbMode(value) { return this.setParam(0x31, value); }
    async getAutoWifiRec() { return this.getParam(0x32); }
    async setAutoWifiRec(value) { return this.setParam(0x32, value); }
    async getHdmiSize() { return this.getParam(0x33); }
    async setHdmiSize(value) { return this.setParam(0x33, value); }
    async getUvcBitrate() { return this.getParam(0x34); }
    async setUvcBitrate(value) { return this.setParam(0x34, value); }
    async getUsbAutoPWROn() { return this.getParam(0x35); }
    async setUsbAutoPWROn(value) { return this.setParam(0x35, value); }
    async getInvertMode() { return this.getParam(0x36); }
    async setInvertMode(value) { return this.setParam(0x36, value); }
    async getWifiAutoClose() { return this.getParam(0x37); }
    async setWifiAutoClose(value) { return this.setParam(0x37, value); }
    async getWifiMode() { return this.getParam(0x38); }
    async setWifiMode(value) { return this.setParam(0x38, value); }
    async getIqStamp() { return this.getParam(0x39); }
    async setIqStamp(value) { return this.setParam(0x39, value); }
    async getStaticIP() { return this.getParam(0x3A); }
    async setStaticIP(value) { return this.setParam(0x3A, value); }
    async getPortNumber() { return this.getParam(0x3B); }
    async setPortNumber(value) { return this.setParam(0x3B, value); }
    // ---- 字符串参数 ----
    async getWifiSSID() { return this.getParam(0x7F); }
    async setWifiSSID(value) { return this.setParam(0x7F, value); }
    async getWifiPassword() { return this.getParam(0x80); }
    async setWifiPassword(value) { return this.setParam(0x80, value); }
    async getCustomWifiSSID() { return this.getParam(0x81); }
    async setCustomWifiSSID(value) { return this.setParam(0x81, value); }
    async getCustomWifiPassword() { return this.getParam(0x82); }
    async setCustomWifiPassword(value) { return this.setParam(0x82, value); }
    /**
     * 获取相机 IP 地址
     */
    async getIp() { return this.getParam(0x83); }
    /**
     * 设置相机 IP 地址（设置后相机可能重启网络，连接会断开）
     */
    async setIp(ip) { return this.setParam(0x83, ip); }
    async getNetGateway() { return this.getParam(0x84); }
    async setNetGateway(gateway) { return this.setParam(0x84, gateway); }
    /**
     * 获取相机时间（格式: YYYY-MM-DD HH:MM:SS）
     */
    async getCameraTime() { return this.getParam(0x85); }
    /**
     * 设置相机时间（格式: YYYY-MM-DD HH:MM:SS，需大于当前时间）
     */
    async setCameraTime(time) { return this.setParam(0x85, time); }
    // ============================================================
    // High-level Quick-Command API — 快捷操作 (协议 2.3.2)
    // ============================================================
    /**
     * 发送快捷操作指令（命令字0 = 0x01）。
     * 响应错误码为 0x00 视为成功，否则抛出错误。
     * @param cmdId     指令 ID（见 QuickCmd）
     * @param subParam  可选子参数（ColorMode / ZoomDirection）
     */
    async quickCommand(cmdId, subParam) {
        const resp = await this.sendCommand(cmdId, exports.RW_SET, subParam === undefined ? undefined : Buffer.from([subParam]), exports.TYPE_QUICK);
        if (resp.errorCode !== 0x00) {
            throw new G1ProtocolError(resp.errorCode, resp.cmdWord, `Quick command 0x${cmdId.toString(16).padStart(2, '0')} failed: ` +
                `error code 0x${resp.errorCode.toString(16).padStart(2, '0')} (${exports.ERROR_CODE_TEXT[resp.errorCode] ?? '未知'})`);
        }
    }
    /**
     * 发送可能导致连接断开的快捷指令（重启 / 关 WiFi 等）。
     * 指令发出后相机主动断开 TCP 属于预期行为，此时视为成功。
     */
    async sendQuickCommandAllowDrop(cmdId, subParam) {
        try {
            await this.quickCommand(cmdId, subParam);
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            // 相机重启/关闭WiFi 会主动断开连接，属预期行为
            if (/(connection closed|disconnected|econnreset|connection reset|socket hang up)/i.test(msg)) {
                return;
            }
            throw err;
        }
    }
    /** 开/关 WiFi — 关闭 WiFi 时连接会断开（断开视为成功） */
    async toggleWifi() { return this.sendQuickCommandAllowDrop(QuickCmd.ToggleWifi); }
    /** 快捷拍照 — 不管在哪种模式下都执行拍照 */
    async capturePhoto() { return this.quickCommand(QuickCmd.Capture); }
    /** 快捷录像 — 不管在哪种模式下都执行录像（再次发送同指令停止录像） */
    async toggleRecord() { return this.quickCommand(QuickCmd.Record); }
    /** 格式化存储卡 */
    async formatSDCard() { return this.quickCommand(QuickCmd.FormatSD); }
    /** 设置彩色/黑白模式 */
    async setColorMode(mode) { return this.quickCommand(QuickCmd.ColorMode, mode); }
    /** 相机陀螺仪校准 */
    async calibrateGyro() { return this.quickCommand(QuickCmd.GyroCalib); }
    /**
     * 设备重启 — 相机重启后 TCP 连接会断开（断开视为成功）。
     * 重启完成后需要重新 connect() 才能继续控制相机。
     */
    async reboot() { return this.sendQuickCommandAllowDrop(QuickCmd.Reboot); }
    /** 变焦 — 放大/缩小倍率 */
    async zoom(direction) { return this.quickCommand(QuickCmd.Zoom, direction); }
}
exports.G1Camera = G1Camera;
