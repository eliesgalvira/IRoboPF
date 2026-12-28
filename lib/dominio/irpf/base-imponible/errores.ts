import { Schema } from "effect"

/**
 * Caso que el módulo reconoce pero no calcula: nunca se convierte en cero ni
 * en una regla aproximada. El precepto identifica la norma que lo rige.
 */
export class BaseImponibleNoSoportada extends Schema.TaggedErrorClass<BaseImponibleNoSoportada>()(
  "BaseImponibleNoSoportada",
  {
    motivo: Schema.String,
    precepto: Schema.String,
  }
) {}
