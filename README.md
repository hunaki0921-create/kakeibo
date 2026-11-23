# 家計簿

iPhone のホーム画面に追加して使う、シンプルな家計簿の Web アプリ（PWA）です。

- 記録はすべて端末の中（IndexedDB）にだけ保存され、サーバーには送られません。
- HTML / CSS / JavaScript のみ。ビルド不要で、そのまま GitHub Pages で動きます。
- 計算のテスト：`tests/calc-test.html` をブラウザで開くか、`node tests/calc.test.js`
