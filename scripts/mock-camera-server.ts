// 常驻 mock G1 相机 TCP 服务端 —— 供 `npm run dev` 联调 UI 使用
// 运行: npx tsx scripts/mock-camera-server.ts [port]   (默认 8888)
//
// 与 mock-camera-test.ts 内嵌服务端的协议逻辑一致,额外支持:
//   - 快捷指令(0x01)与设备信息(0x00)命令字,统一回成功
//   - 每条指令的收发日志

import * as net from 'net';
import { G1Camera, ParamType, crc8, HEADER_COMMAND, HEADER_RESPONSE, PARAM_DEFS } from '../G1Camera';

const PORT = Number(process.argv[2] ?? 8888);

// ---- 模拟相机的参数存储(从 PARAM_DEFS 初始化默认值) ----
const store = new Map<number, number>();
for (const def of Object.values(PARAM_DEFS)) {
	if (def.type === ParamType.Int) {
		store.set(def.id, typeof def.defaultValue === 'number' ? def.defaultValue : 0);
	}
}

function buildResponse(cmdWord: number, dataType: number, data: number[]): Buffer {
	const bytes = [HEADER_RESPONSE, 0, cmdWord, 0x00, dataType, ...data];
	bytes[1] = bytes.length + 1; // 含校验位
	const before = Buffer.from(bytes);
	return Buffer.concat([before, Buffer.from([crc8(before)])]);
}

const server = net.createServer((sock) => {
	const peer = `${sock.remoteAddress}:${sock.remotePort}`;
	console.log(`[mock] client connected: ${peer}`);

	let buf = Buffer.alloc(0);
	sock.on('data', (chunk) => {
		buf = Buffer.concat([buf, chunk]);
		while (buf.length >= 2) {
			if (buf[0] !== HEADER_COMMAND) { buf = buf.subarray(1); continue; }
			const len = buf[1];
			if (buf.length < len) break;
			const packet = buf.subarray(0, len);
			buf = buf.subarray(len);

			const cmdWord = packet[2];
			const rw = packet[3];
			const paramId = packet[4];
			const value = packet[5];

			// 快捷指令(0x01)/设备信息(0x00):统一回成功
			if (cmdWord !== 0x07) {
				console.log(`[mock] quick/device cmd 0x${cmdWord.toString(16)} param 0x${paramId.toString(16)} -> ok`);
				sock.write(buildResponse(cmdWord, 0x01, [0x00]));
				continue;
			}
			if (!store.has(paramId)) {
				// 模拟"参数不存在"错误:命令字 0xff,错误码 0x02
				const bytes = [HEADER_RESPONSE, 0, 0xff, 0x02, 0x01];
				bytes[1] = bytes.length + 1;
				const before = Buffer.from(bytes);
				sock.write(Buffer.concat([before, Buffer.from([crc8(before)])]));
				console.log(`[mock] unknown param 0x${paramId.toString(16)} -> error 0x02`);
				continue;
			}
			if (rw === 0x01) {
				store.set(paramId, value);
			}
			const current = store.get(paramId)!;
			console.log(`[mock] ${rw === 0x01 ? 'SET' : 'GET'} param 0x${paramId.toString(16)} = ${current}`);
			sock.write(buildResponse(cmdWord, 0x01, [current]));
		}
	});

	sock.on('close', () => console.log(`[mock] client disconnected: ${peer}`));
	sock.on('error', (err) => console.log(`[mock] socket error: ${err.message}`));
});

server.listen(PORT, '0.0.0.0', () => {
	console.log(`[mock] G1 mock camera listening on 0.0.0.0:${PORT} — connect with 127.0.0.1:${PORT}`);
});
