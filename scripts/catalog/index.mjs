// Łączy wszystkie części katalogu w jedną listę kategorii.
import a from "./a-fresh.mjs";
import b from "./b-meat-drinks.mjs";
import c from "./c-sweets-dry-frozen.mjs";
import d from "./d-home-care.mjs";
import e from "./e-other.mjs";

export const catalog = [...a, ...b, ...c, ...d, ...e];
export default catalog;
