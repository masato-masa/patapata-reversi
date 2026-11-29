# ぱたぱたリバーシ（patapata-reversi）

ひとり用リバーシ詰め（全 40 面・8 ワールド）。仕様・検証は README.md。全アプリ共通の進め方は C:\claude\CLAUDE.md。

- ヘッダー・シート・ホームは shared-ui（`src/styles/shared/`・`src/ui/shared/` は生成物。直接編集しない）。
- 面は `npm run levels` で作る（`scripts/gen-levels.ts`）。パラメータを変えたら `npm test`（audit）を必ず流す。
- 保存キーの接頭辞は `patapata:`。公開は `npm run deploy`（gh-pages）。
