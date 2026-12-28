/**
 * Lo que happy-dom no trae y la web usa: `document.fonts`, la lista de
 * fuentes del documento. Aquí no se carga ninguna, así que nunca avisa de
 * una carga y ya está lista.
 */
if (!("fonts" in document))
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: Object.assign(new EventTarget(), { ready: Promise.resolve() }),
  })
