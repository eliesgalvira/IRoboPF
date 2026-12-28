/** Iconos de trazo de la interfaz. Todos decorativos: el control que los lleva tiene su propio nombre. */
const Trazo = (props: { readonly d: string; readonly lado?: number }) => (
  <svg
    width={props.lado ?? 10}
    height={props.lado ?? 10}
    viewBox="0 0 10 10"
    aria-hidden="true"
  >
    <path
      d={props.d}
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
)

export const IconoPlegar = () => <Trazo d="M3.5 1.5 7 5 3.5 8.5" />
export const IconoAbajo = () => <Trazo d="M1.8 3.6 5 6.8l3.2-3.2" lado={9} />
export const IconoDerecha = () => <Trazo d="M1 5h8M6 2l3 3-3 3" lado={11} />
export const IconoIzquierda = () => <Trazo d="M9 5H1M4 2 1 5l3 3" lado={11} />
export const IconoCerrar = () => <Trazo d="M2 2l6 6M8 2 2 8" lado={12} />

export const IconoSol = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="3" />
    <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
  </svg>
)

export const IconoLuna = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1Z" />
  </svg>
)

export const IconoFuera = () => (
  <Trazo d="M4 2H2v6h6V6M5.5 1H9v3.5M9 1 4.5 5.5" lado={11} />
)
export const IconoBien = () => <Trazo d="M1.8 5.3 4 7.4 8.2 2.6" lado={12} />
export const IconoMal = () => <Trazo d="M2.5 2.5l5 5M7.5 2.5l-5 5" lado={12} />
export const IconoGira = () => (
  <Trazo d="M5 1.2A3.8 3.8 0 1 1 1.2 5" lado={12} />
)
export const IconoAmpliar = () => (
  <Trazo d="M1.5 4V1.5H4M6 1.5h2.5V4M8.5 6v2.5H6M4 8.5H1.5V6" lado={12} />
)
export const IconoReducir = () => (
  <Trazo d="M4 1.5V4H1.5M8.5 4H6V1.5M6 8.5V6h2.5M1.5 6H4v2.5" lado={12} />
)
