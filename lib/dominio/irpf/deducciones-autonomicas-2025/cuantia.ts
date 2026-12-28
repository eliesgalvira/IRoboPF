/**
 * Importes que se explican solos.
 *
 * Una `Cuantia` es una fracción exacta de céntimo junto con el cálculo que la produce. Las reglas
 * encadenan operaciones y no redondean: el importe pasa a céntimos una sola vez, al final, con la
 * mitad hacia arriba.
 */

/** Formatea céntimos exactos en `BigInt` sin pasar nunca por `Number`. */
export const eurosBigInt = (centimos: bigint): string => {
  const signo = centimos < 0n ? "-" : ""
  const abs = centimos < 0n ? -centimos : centimos
  return `${signo}${abs / 100n},${(abs % 100n).toString().padStart(2, "0")}`
}

/** Puntos básicos en porcentaje: 1500n → «15», 750n → «7,5». */
const porcentajeTexto = (puntosBasicos: bigint): string => {
  const [enteros, decimales] = eurosBigInt(puntosBasicos).split(",")
  const resto = decimales!.replace(/0+$/, "")
  return resto === "" ? enteros! : `${enteros},${resto}`
}

export class Cuantia {
  private constructor(
    private readonly num: bigint,
    private readonly den: bigint,
    readonly texto: string,
    /** El texto necesita paréntesis dentro de un producto o de una división. */
    private readonly compuesta: boolean = false
  ) {}

  static centimos(valor: bigint, nombre = ""): Cuantia {
    return new Cuantia(
      valor,
      1n,
      `${nombre === "" ? "" : `${nombre} `}${eurosBigInt(valor)} €`
    )
  }

  static readonly cero = Cuantia.centimos(0n)

  static suma(sumandos: ReadonlyArray<Cuantia>): Cuantia {
    const con = sumandos.filter((s) => s.num !== 0n)
    if (con.length === 0) return sumandos[0] ?? Cuantia.cero
    return con.reduce(
      (a, b) =>
        new Cuantia(
          a.num * b.den + b.num * a.den,
          a.den * b.den,
          `${a.texto} + ${b.texto}`,
          true
        )
    )
  }

  static min(...opciones: readonly [Cuantia, ...Array<Cuantia>]): Cuantia {
    return Cuantia.extremo("min", opciones, (a, b) => b.compara(a) < 0)
  }

  static max(...opciones: readonly [Cuantia, ...Array<Cuantia>]): Cuantia {
    return Cuantia.extremo("max", opciones, (a, b) => b.compara(a) > 0)
  }

  private static extremo(
    nombre: string,
    opciones: ReadonlyArray<Cuantia>,
    gana: (a: Cuantia, b: Cuantia) => boolean
  ): Cuantia {
    const elegida = opciones.reduce((a, b) => (gana(a, b) ? b : a))
    return opciones.length === 1
      ? elegida
      : new Cuantia(
          elegida.num,
          elegida.den,
          `${nombre}(${opciones.map((o) => o.texto).join("; ")})`
        )
  }

  private get factor(): string {
    return this.compuesta ? `(${this.texto})` : this.texto
  }

  /** `puntosBasicos` por diezmil: `1500n` es el 15 %. El 100 % no aparece en el cálculo. */
  porcentaje(puntosBasicos: bigint): Cuantia {
    return puntosBasicos === 10_000n
      ? this
      : new Cuantia(
          this.num * puntosBasicos,
          this.den * 10_000n,
          `${porcentajeTexto(puntosBasicos)} % × ${this.factor}`
        )
  }

  por(num: bigint, den = 1n, texto?: string): Cuantia {
    return num === den
      ? this
      : new Cuantia(
          this.num * num,
          this.den * den,
          `${this.factor} × ${texto ?? (den === 1n ? num : `${num}/${den}`)}`
        )
  }

  entre(n: bigint): Cuantia {
    return n === 1n
      ? this
      : new Cuantia(this.num, this.den * n, `${this.factor} / ${n}`)
  }

  hasta(tope: Cuantia): Cuantia {
    return Cuantia.min(this, tope)
  }

  /** Resta que no baja de cero. */
  menos(resta: Cuantia): Cuantia {
    if (resta.num === 0n) return this
    const num = this.num * resta.den - resta.num * this.den
    return new Cuantia(
      num > 0n ? num : 0n,
      this.den * resta.den,
      `max(0; ${this.texto} − ${resta.factor})`
    )
  }

  mas(otra: Cuantia): Cuantia {
    return Cuantia.suma([this, otra])
  }

  compara(otra: Cuantia): number {
    const d = this.num * otra.den - otra.num * this.den
    return d < 0n ? -1 : d > 0n ? 1 : 0
  }

  /** Antepone una circunstancia que el cálculo no deja ver. */
  con(nota: string): Cuantia {
    return new Cuantia(
      this.num,
      this.den,
      `${nota}: ${this.texto}`,
      this.compuesta
    )
  }

  /** Céntimos con la mitad hacia arriba; las cuantías nunca son negativas. */
  get redondeada(): bigint {
    return (this.num * 2n + this.den) / (2n * this.den)
  }
}

export const eur = (centimos: bigint): Cuantia => Cuantia.centimos(centimos)
export const { suma, min, max } = Cuantia
