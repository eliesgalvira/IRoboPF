// La configuración de Vite resuelve el alias raíz con utilidades de URL de Node.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { fileURLToPath } from "node:url"

import solid from "@solidjs/vite-plugin"
import { defineConfig } from "vite"

// Sitio estático: `vite build` deja en `dist/` todo lo que se publica. La base relativa permite
// servirlo desde la raíz de un dominio o desde cualquier subcarpeta de un espejo estático.
export default defineConfig({
  base: "./",
  plugins: [solid()],
  // El motor lee de `process.env` los interruptores de su diagnóstico de rendimiento. En el
  // navegador no existe: sin esto, `vite` en desarrollo se para con «process is not defined».
  define: { "process.env": {} },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  build: {
    outDir: "dist",
    target: "es2022",
    // Las direcciones de la versión anterior son páginas propias: abren en cualquier alojamiento
    // estático que sirva `auditoria.html` en `/auditoria`.
    rolldownOptions: {
      input: [
        "index.html",
        "auditoria.html",
        "errata.html",
        "liquidacion-irpf.html",
      ],
    },
    // Los facsímiles sellados son ficheros propios, con la misma huella que
    // el manifiesto: nunca se incrustan como data URL.
    assetsInlineLimit: (fichero) =>
      fichero.includes("/lib/procedencia/facsimiles/") ? false : undefined,
  },
})
