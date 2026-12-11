// Punto de entrada del 3D: se carga aparte (import dinámico) para no engordar la primera carga.
export { Render3D, hayWebgl, type Calidad } from './render3d';
export { cargarKit } from './kit';
export { dibujarCapa } from './capa';
