/* El alto del gráfico cuando su tarjeta es más alta que él. En PC las tarjetas
   de una fila miden lo mismo, y a un gráfico de alto fijo le sobraba una franja
   blanca arriba y otra abajo: la tarjeta mide lo que sobra y se lo da. */
import { createContext, useContext } from "react";
import { KIT_CHART_GEOMETRY } from "../../visual-kit/foundations";

/** Lo que le sobra a la tarjeta, en px; negativo si le faltan unos pocos. Cero en el teléfono y en una hoja. */
export const AltoSobrante = createContext(0);
export const useAltoDeGrafico = () => KIT_CHART_GEOMETRY.height + useContext(AltoSobrante);
