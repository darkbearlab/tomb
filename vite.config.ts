import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

// 用相對路徑，放在 GitHub Pages 的子路徑（/tomb/）或包進 App 都能跑。
// 三個頁面：遊戲本體（index.html）、電腦用的房間編輯器（editor.html）、特效試作（fxlab.html）
export default defineConfig({
  base: './',
  build: { rollupOptions: { input: { index: page('./index.html'), editor: page('./editor.html'), fxlab: page('./fxlab.html') } } },
});
