import { defineConfig } from 'vite';

// 用相對路徑，放在 GitHub Pages 的子路徑（/tomb/）或包進 App 都能跑
export default defineConfig({ base: './' });
