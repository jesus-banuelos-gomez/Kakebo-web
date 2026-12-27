import { save } from "./storage.js";
import { ageAt, greeting, today, validDate } from "./ledger.js";
import { $, form, val, template } from "./ui.js";
export function profileForm(db, done, back) {
  const p = db.profile || {};
  form(
    p.firstName ? "Editar mi perfil" : "¿Cómo te llamas?",
    template("profileFields"),
    () => {
      const profile = {
        firstName: val("firstName"),
        lastName: val("lastName"),
        birth: val("birth"),
        nickname: val("nickname"),
      };
      save({ ...db, profile });
      db.profile = profile;
      if (document.body.dataset.page === "home")
        $("main h1").textContent = greeting(profile);
      done();
    },
    back ? "Guardar y continuar" : "Guardar perfil",
  );
  for (const key of ["firstName", "lastName", "birth", "nickname"])
    $("#" + key).value = p[key] || "";
  $("#birth").max = today();
  const showAge = () => {
    const birth = val("birth");
    const age = validDate(birth) && birth <= today() ? ageAt(birth) : null;
    $("#age").textContent =
      age === null ? "" : "Edad · " + age + (age === 1 ? " año" : " años");
  };
  $("#birth").oninput = showAge;
  showAge();
  if (back) {
    $("#close").textContent = "Atrás";
    $("#close").setAttribute("aria-label", "Atrás");
    $("#close").onclick = back;
  }
  $("#firstName").focus();
}
