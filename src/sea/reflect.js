// Anything else on the page that wants to show the sea gets it here, right
// after it is drawn (a WebGL picture is gone once the browser has shown it).
export const reflections = new Set()
export const reflect = (canvas) => { for (const f of reflections) f(canvas) }
