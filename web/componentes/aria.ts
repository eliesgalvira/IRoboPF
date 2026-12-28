/** Valor de un atributo ARIA booleano: el DOM lo quiere como texto. */
export const aria = (valor: boolean): "true" | "false" =>
  valor ? "true" : "false"
