import { defineConfig } from 'vite'
import laravel from 'laravel-vite-plugin'
import react from '@vitejs/plugin-react'

export default defineConfig({
    plugins: [laravel({ input: ['resources/js/app.tsx'], refresh: true }), react()],
    build: {
        // Laravel serves these static assets directly from public/.
        rollupOptions: { external: [/^\/fonts\/[\w-]+\.woff2$/, /^\/hero\/[\w-]+\.webp$/] },
        chunkSizeWarningLimit: 750,
        license: { fileName: 'licenses.md' },
    },
})
