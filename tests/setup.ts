// 라이브 파이프라인 테스트가 .env.local의 키를 사용하도록 로드 (값은 출력하지 않음)
import fs from "node:fs";
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
