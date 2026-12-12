// Ajustes del motor de vidrio para FlowTracker (plan 2027, fase 2). El motor
// (src/vendor/liquid-glass, sin editar) expone sus constantes como objetos;
// aquí se templan una sola vez, antes de que dibuje nada. Medido cuadro por
// cuadro con `npm run qa:vidrio-animaciones` (Gonzalo, 2026-12-11: «no estás
// validando algunas animaciones y cómo se ve»):
//
//  - COHESION apagada: dos botones a menos de 6 px (las flechas del mes y el
//    mes, los chips en fila) se fundían en una sola gota con un puente
//    blando. En la librería es para grupos de un mismo control; aquí cada
//    botón es otro y el puente se leía como un error.
//  - El destello de la presión (GLOW) y la luz del puntero (LIGHT) bajan: con
//    los valores de la librería un botón grafito presionado se volvía gris
//    claro y su texto blanco desaparecía. El destello aclara la luminancia
//    L → L^(1/(1+amount)): con 0.9 el grafito (#262624) llegaba a #616161;
//    con 0.15 llega a ~#2F2F2D, se nota sin lavar el botón.

import { COHESION, GLOW, GLOW_SMALL, LIGHT, RESOLUTION } from "../vendor/liquid-glass/engine";

//  - A la densidad del iPhone (3): con el tope de 2 de la librería el borde
//    del vidrio salía borroso, estirado 1.5×.
COHESION.on = false;
RESOLUTION.maxDpr = 3;
GLOW.amount = 0.15;
GLOW_SMALL.amount = 0.15;
LIGHT.strength = 0.04;
LIGHT.strengthDark = 0.04;

export const GLASS_TUNED = true;
