/* Antes de pintar nada: el tema con el que se cerró la app, para que abrir en
   oscuro no empiece con un destello claro. Va aparte porque la política de
   seguridad no deja guiones dentro de la página. */
try {
  var tema = localStorage.getItem("flowtracker.tema");
  if (tema === "dark" || tema === "light") {
    document.documentElement.dataset.theme = tema;
    document.querySelector('meta[name="theme-color"]').content = tema === "dark" ? "#0F0F0E" : "#E8E6E0";
  }
} catch (error) { /* sin almacenamiento: sigue al sistema */ }
