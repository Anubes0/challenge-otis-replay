import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base` é o caminho onde o site é servido. Localmente é "/"; no GitHub Pages o workflow define
// VITE_BASE=/<nome-do-repositório>/ (o roteamento usa "#/", então não precisa de reescrita de endereços).
// Portas próprias para não conflitar com outros projetos.
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  server: { port: 5181, strictPort: true },
  preview: { port: 5182, strictPort: true },
});
