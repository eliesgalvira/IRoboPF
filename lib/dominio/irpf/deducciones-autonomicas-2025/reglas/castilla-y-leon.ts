import type { Comunidad2025 } from "../comunidad"
import { type Cuantia, eur } from "../cuantia"
import { type Hechos, type Regla2025, sinAyuda } from "../hechos"

/** Importe por hijo según su orden; el segundo es el del medio rural (págs. 283-286). */
const POR_ORDEN = [101_000n, 147_500n, 235_100n] as const
const POR_ORDEN_RURAL = [142_000n, 207_000n, 330_000n] as const

/**
 * Límite de renta del art. 10.1: BI menos el mínimo hasta 18.900 €. El Manual resta el autonómico
 * (0520) y el art. 10.2.i, el estatal (0519).
 */
const segunRenta = (
  h: Hechos,
  regla: (cumple: boolean) => Cuantia
): Cuantia => {
  const con = (minimo: bigint) => () => regla(h.bi - minimo <= 1_890_000n)
  return h.lecturas(
    "la BI menos el mínimo cumple el límite de 18.900,00 € con un mínimo y no con el otro (Manual: casilla 0520; art. 10.2.i: mínimo estatal)",
    con(h.minimoAutonomico),
    con(h.minimoEstatal)
  )
}

const conLimiteDeRenta = (h: Hechos, cuantia: () => Cuantia): Cuantia =>
  segunRenta(h, (cumple) =>
    cumple ? cuantia() : h.sinDerecho("BI menos mínimo > 18.900,00 €")
  )

/** Las deducciones por hijos no van con las ayudas de la Junta por lo mismo (págs. 285-292). */
const BONO = "Bono Nacimiento u otra ayuda de la Junta por el mismo hecho"

/** Nacimiento y adopción: el doble con discapacidad del 33 % o más. */
const porHijos: Regla2025 = sinAyuda(BONO, (h) =>
  h.repartida((p) =>
    p.porOrden(h.municipio ? POR_ORDEN_RURAL : POR_ORDEN).por(p.con33 ? 2n : 1n)
  )
)

/**
 * Art. 9.a-f (págs. 306-309): 15 % con la base conjunta de las tres fichas hasta el 10 % de las bases
 * liquidables. Solo la de I+D+i no tiene límite de renta, así que la base de las otras dos cuenta
 * cuando lo cumplen.
 */
const articulo9 = (h: Hechos, otrasConDerecho: boolean): Cuantia => {
  const limite = h.porcentajeDeBases(1000n)
  h.baseCompartida(
    [
      "cyl_recuperacion_patrimonio_historico_cultural_natural",
      "cyl_donaciones_fundaciones_patrimonio",
      "cyl_donaciones_idi",
    ],
    limite,
    "art. 10.3.b; pág. 309",
    (codigo) => codigo === "cyl_donaciones_idi" || otrasConDerecho
  )
  return h.basePropia.hasta(limite).porcentaje(1500n)
}

export const castillaYLeon: Comunidad2025 = {
  reglas: {
    // Págs. 282-283: 1.000 € más por cada hijo desde el sexto y 600 € con discapacidad del 65 %.
    cyl_familia_numerosa: (h) => {
      const n = h.numeroHijos(3)
      const importe = n >= 5 ? 250_000n : n === 4 ? 150_000n : 60_000n
      return eur(importe)
        .mas(eur(100_000n).por(BigInt(Math.max(0, n - 5))))
        .mas(eur(h.modalidad.discapacidad65 === true ? 60_000n : 0n))
        .entre(h.titulares)
    },

    // Los incrementos y saldos de años anteriores van por importe declarado. La incompatibilidad con el
    // Bono Nacimiento es por hijo: la solicitud trae solo a los hijos por los que no se cobra.
    cyl_nacimiento_adopcion_hijos: porHijos,

    // Págs. 286-288: el 50 % de la de nacimiento si son dos hijos y el 100 % si son más. Los 901 € de
    // los dos años siguientes y los partos anteriores van por importe declarado.
    cyl_partos_adopciones_multiples: (h) => {
      const hijos = h.personas.length
      if (hijos < 2)
        h.exige("al menos dos hijos del mismo parto o adopción en 'personas'")
      return porHijos(h).porcentaje(hijos === 2 ? 5000n : 10_000n)
    },

    // Págs. 293-294.
    cyl_contribuyentes_discapacidad: (h) => {
      const mayor = h.edad >= 65
      const importe = {
        SinDiscapacidad: 0n,
        Discapacidad33a64: mayor ? 30_000n : 0n,
        Discapacidad65OMas: mayor ? 65_600n : 30_000n,
      }[h.discapacidad._tag]
      return conLimiteDeRenta(h, () => eur(importe))
    },

    // Págs. 288-289: el primer importe es el de la adopción internacional.
    cyl_gastos_adopcion: sinAyuda(BONO, (h) =>
      eur(h.colectivo ? 362_500n : 78_400n)
        .por(h.unidades)
        .entre(h.titulares)
    ),

    // Págs. 289-291: empleado de hogar o centro infantil, con el gasto propio del contribuyente. En
    // un centro, el incremento estatal por maternidad se resta después del límite.
    cyl_cuidado_hijos_menores: (h) => {
      const hogar = h.clase("hogar", "centro") === "hogar"
      const gasto = h.basePropia
      const neto = gasto.menos(h.ayudas)
      return conLimiteDeRenta(h, () =>
        hogar
          ? gasto.porcentaje(3000n).hasta(eur(32_200n)).hasta(neto)
          : neto.hasta(eur(132_000n)).menos(h.deduccionEstatal)
      )
    },

    // Págs. 297-299.
    cyl_rehabilitacion_subvencionada_eficiencia_sostenibilidad_discapacidad: (
      h
    ) => h.basePropia.hasta(eur(2_000_000n)).porcentaje(1500n),

    // Págs. 299-302.
    cyl_rehabilitacion_viviendas_medio_rural_alquiler: (h) =>
      h.basePropia.hasta(eur(2_000_000n)).porcentaje(1500n),

    // Págs. 302-304: 25 % hasta 612 € en el medio rural, sin pasar de lo pagado neto de ayudas.
    cyl_arrendamiento_vivienda_jovenes: (h) => {
      h.menorDe(36)
      const pago = h.basePropia
      return conLimiteDeRenta(h, () =>
        (h.municipio
          ? pago.porcentaje(2500n).hasta(eur(61_200n))
          : pago.porcentaje(2000n).hasta(eur(45_900n))
        ).hasta(pago.menos(h.ayudas))
      )
    },

    // Págs. 294-297: primera vivienda habitual en el medio rural desde el 1-1-2023; los derechos
    // anteriores siguen con los requisitos de su origen.
    cyl_vivienda_jovenes_medio_rural: (h) => {
      h.menorDe(36)
      h.rentaMenorDe(h.valorBien, 15_000_000n, "valor de la vivienda")
      return conLimiteDeRenta(h, () =>
        h.basePropia.hasta(eur(1_000_000n)).porcentaje(1500n)
      )
    },

    // Págs. 311-313: el año del primer pago y los cuatro siguientes, con visado del proyecto entre el
    // 1-9-2011 y el 31-12-2012, que afirma la solicitud.
    cyl_vivienda_nueva_construccion: (h) => {
      h.ejercicioOrigen(2021)
      return h.basePropia.hasta(eur(904_000n)).porcentaje(750n)
    },

    // Págs. 304-306: `baseCentimos` es la parte del contribuyente en la base máxima del proyecto que
    // certifica la entidad (100.000 € por empleo y 50.000 € por TRADE o familiar colaborador).
    cyl_fomento_emprendimiento: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(1_000_000n)),

    // Págs. 309-311: el máximo es por vehículo de hasta 40.000 €, se reparte entre sus adquirentes y
    // descuenta la deducción estatal por el mismo vehículo.
    cyl_movilidad_sostenible: (h) => {
      h.rentaHasta(h.valorBien, 4_000_000n, "precio del vehículo")
      const estatal = h.deduccionEstatal
      const pago = h.base.porcentaje(1500n)
      const maximo = eur(400_000n)
      return h.lecturas(
        "entre varios adquirentes la norma no dice si la deducción estatal se resta antes o después de repartir el máximo (pág. 310)",
        () => pago.hasta(maximo.menos(estatal).entre(h.titulares)),
        () => pago.hasta(maximo.entre(h.titulares).menos(estatal))
      )
    },

    cyl_recuperacion_patrimonio_historico_cultural_natural: (h) =>
      conLimiteDeRenta(h, () => articulo9(h, true)),
    cyl_donaciones_fundaciones_patrimonio: (h) =>
      conLimiteDeRenta(h, () => articulo9(h, true)),
    cyl_donaciones_idi: (h) =>
      h.otraDe([
        "cyl_recuperacion_patrimonio_historico_cultural_natural",
        "cyl_donaciones_fundaciones_patrimonio",
      ]) === undefined
        ? articulo9(h, true)
        : segunRenta(h, (cumple) => articulo9(h, cumple)),

    // Págs. 292-293: con un hijo menor de 4 años. El Manual reparte las cuotas antes del límite y el
    // art. 10.3.a, la deducción. El saldo de 2022 va por importe declarado.
    cyl_cuotas_seguridad_social_empleados_hogar: sinAyuda(BONO, (h) =>
      conLimiteDeRenta(h, () => {
        const tope = eur(30_000n)
        return h.lecturas(
          "el Manual reparte las cuotas antes del límite de 300 € y el art. 10.3.a reparte la deducción, y aquí no coinciden (pág. 292)",
          () => h.base.porcentaje(1500n).hasta(tope).entre(h.titulares),
          () => h.base.entre(h.titulares).porcentaje(1500n).hasta(tope)
        )
      })
    ),
  },
}
