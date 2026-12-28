import "@fontsource-variable/public-sans"
import "@fontsource-variable/source-serif-4"
import "@fontsource/ibm-plex-mono/400.css"
import "@fontsource/ibm-plex-mono/500.css"
import "@fontsource/ibm-plex-mono/600.css"
import "./estilos.css"

import { render } from "@solidjs/web"

import { crearMotorIrpf } from "@/lib/dominio/irpf/index"

import { App } from "./App"

const raiz = document.getElementById("raiz")
if (raiz !== null) {
  const motor = crearMotorIrpf()
  render(() => <App motor={motor} />, raiz)
}
