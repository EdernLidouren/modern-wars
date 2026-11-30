#!/usr/bin/env python3
"""Vérifie la parité des traductions i18n (data/i18n/<langue>/<domaine>.json)
contre une langue de référence, écrit un rapport dans un fichier.

Outil de DÉVELOPPEMENT, autonome : ne dépend d'aucun module du jeu (le
moteur i18n vit dans lib/i18n.js, jamais importé ici), lecture seule des
fichiers i18n, écriture du seul fichier de rapport. Lancé à la demande :

    python tools/check_i18n_parity.py [--verbose] [--sort] [--output CHEMIN]

Données PURES en JSON (voir data/i18n/README.md) : json.load() suffit,
aucun parsing complexe. Code de sortie : 0 si toutes les langues sont
synchrones avec REFERENCE_LANG (aucun domaine manquant, aucune clé
divergente, aucune valeur vide), non nul sinon — utilisable en vérification
automatique. Une valeur vide dans TOUTES les langues est un silence VOULU
(ex. un fragment d'annonce que le jeu omet quand il est vide), jamais une
divergence ; vide dans une langue seulement, c'est une traduction
manquante. --verbose ajoute une section indicative (valeurs identiques à
la référence) qui n'influence JAMAIS le code de sortie.

ORDRE DES CLÉS : chaque fichier doit garder ses clés triées par ordre
alphabétique (tri Python, par point de code), pour que chaque famille de
clés (door.*, entity.*, passage.*...) reste d'un seul bloc. Un fichier non
trié est une divergence. --sort réécrit les fichiers non triés dans l'ordre
attendu (même format : indentation de 2, UTF-8, saut de ligne final), avant
l'analyse : ajouter une clé n'importe où puis lancer --sort suffit.

TYPOGRAPHIE PROPRE À UNE LANGUE (TYPOGRAPHY) : en français, espace
insécable avant « : » et à l'intérieur des guillemets, espace fine
insécable avant « ; », « ! » et « ? ». Une espace ordinaire à ces places
est une divergence ; --sort la remplace. On tape donc des espaces
ordinaires (une insécable est invisible dans un éditeur) et l'outil pose
la bonne. Pour le lecteur d'écran, rien ne change ; une plage braille ne
coupe plus la ligne juste avant le signe.

GUILLEMETS DROITS (") : signalés dans toutes les langues, jamais corrigés
d'office (l'outil ne peut pas deviner lequel ouvre et lequel ferme). En
français « », en anglais “ ”.
"""

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path

# Langue de RÉFÉRENCE : toutes les autres langues sont vérifiées CONTRE
# elle (domaines attendus, clés attendues). Change cette seule ligne pour
# vérifier contre une autre langue.
REFERENCE_LANG = "fr"

I18N_ROOT = Path(__file__).resolve().parent.parent / "data" / "i18n"
DEFAULT_REPORT_PATH = Path(__file__).resolve().parent / "i18n_parity_report.txt"


def discover_languages(root):
    """Sous-dossiers de data/i18n/ = les langues présentes — AGNOSTIQUE au
    nombre et à leur nom, aucune langue codée en dur ici (seule
    REFERENCE_LANG l'est, ci-dessus)."""
    return sorted(p.name for p in root.iterdir() if p.is_dir())


def load_domain_files(lang_dir):
    """Charge tous les .json d'UN dossier de langue (jamais récursif : un
    futur sous-dossier, ex. dialogues/, a sa propre structure — voir
    data/i18n/README.md, "Convention future") -> { domaine: {path, data,
    error} }. Ne lève JAMAIS : un JSON malformé est capturé ici, signalé
    plus tard dans le rapport (voir "Robustesse", jamais un crash silencieux
    ni un plantage du script entier pour UN fichier fautif)."""
    files = {}
    for path in sorted(lang_dir.glob("*.json")):
        try:
            with path.open(encoding="utf-8") as f:
                data = json.load(f)
        except (json.JSONDecodeError, OSError) as error:
            files[path.stem] = {"path": path, "data": None, "error": str(error)}
            continue
        files[path.stem] = {"path": path, "data": data, "error": None}
    return files


NBSP = "\u00a0"   # espace insécable
NNBSP = "\u202f"  # espace fine insécable

# Règles par langue : (motif d'une espace ORDINAIRE mal placée, espace à
# mettre). Une langue absente n'a aucune règle.
TYPOGRAPHY = {
    "fr": [
        (re.compile(r" (?=[;!?])"), NNBSP),
        (re.compile(r" (?=:)"), NBSP),
        (re.compile(r"(?<=«) "), NBSP),
        (re.compile(r" (?=»)"), NBSP),
    ],
}


def typeset(lang, value):
    """Valeur avec les espaces de la typographie de `lang` (voir
    TYPOGRAPHY) ; un nom en objet de formes l'est forme par forme."""
    rules = TYPOGRAPHY.get(lang)
    if not rules:
        return value
    if isinstance(value, dict):
        return {k: typeset(lang, v) for k, v in value.items()}
    if not isinstance(value, str):
        return value
    for pattern, space in rules:
        value = pattern.sub(space, value)
    return value


def has_straight_quote(value):
    """Un guillemet droit (") dans la valeur, ou dans l'une de ses formes."""
    if isinstance(value, dict):
        return any(has_straight_quote(v) for v in value.values())
    return isinstance(value, str) and '"' in value


def is_empty(value):
    """Valeur vide : une chaîne vide, ou un nom écrit en objet de formes
    ({ "base": ..., "def": ... }, voir doc/i18n.md/"Grammaire des textes")
    dont la base est vide ou absente. Les autres formes d'un objet sont
    propres à chaque langue : jamais comparées entre langues."""
    if isinstance(value, dict):
        return value.get("base", "") == ""
    return value == ""


def dump_sorted(path, data):
    """Écrit un fichier de domaine trié, au format commun de data/i18n/."""
    text = json.dumps(dict(sorted(data.items())), ensure_ascii=False, indent=2) + "\n"
    with path.open("w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def sort_files(per_lang_files):
    """--sort : réécrit les fichiers lisibles dont les clés ne sont pas
    triées ou dont la typographie est à reprendre (voir TYPOGRAPHY), met à
    jour les données chargées. Renvoie les étiquettes des fichiers
    réécrits."""
    rewritten = []
    for lang, files in per_lang_files.items():
        for domain, info in files.items():
            data = info["data"]
            if data is None:
                continue
            typeset_data = {k: typeset(lang, v) for k, v in data.items()}
            if list(data) == sorted(data) and typeset_data == data:
                continue
            dump_sorted(info["path"], typeset_data)
            info["data"] = dict(sorted(typeset_data.items()))
            rewritten.append(rel_label(lang, domain))
    return rewritten


def rel_label(lang, domain):
    """Étiquette lisible "lang/domaine.json" — TOUJOURS le fichier concerné,
    jamais juste la clé seule (voir consigne : savoir où corriger)."""
    return f"{lang}/{domain}.json"


def analyze(languages, per_lang_files):
    """Calcule TOUT ce que le rapport affichera — aucune I/O ici, juste des
    données, pour que le formatage (render_report) reste séparé du calcul.
    Renvoie (counts, parse_errors, file_parity, per_file, problems) —
    `problems` est la liste à PLAT de toutes les lignes qui comptent pour
    le VERDICT/code de sortie (jamais les valeurs identiques, indicatives
    seulement)."""
    ref_files = per_lang_files[REFERENCE_LANG]
    problems = []

    # a. Comptage par langue (total, tous domaines confondus).
    counts = {
        lang: sum(len(f["data"]) for f in files.values() if f["data"] is not None)
        for lang, files in per_lang_files.items()
    }

    # Erreurs de lecture JSON — la plus BLOQUANTE des divergences (rien
    # d'autre n'est comparable pour ce fichier), signalée à part.
    parse_errors = []
    for lang, files in per_lang_files.items():
        for domain, info in files.items():
            if info["error"] is not None:
                parse_errors.append((rel_label(lang, domain), info["error"]))
    problems.extend(f"{label} : JSON invalide" for label, _ in parse_errors)

    # b. Parité de fichiers : un domaine ENTIER manquant (ou en trop) est
    # un trou d'un autre ordre qu'une clé manquante — signalé séparément.
    ref_domains = set(ref_files.keys())
    file_parity = []  # (lang, domain, "manquant"|"en trop")
    for lang in languages:
        if lang == REFERENCE_LANG:
            continue
        lang_domains = set(per_lang_files[lang].keys())
        for domain in sorted(ref_domains - lang_domains):
            file_parity.append((lang, domain, "manquant"))
        for domain in sorted(lang_domains - ref_domains):
            file_parity.append((lang, domain, "en trop"))
    problems.extend(
        f"{rel_label(lang, domain)} : domaine {status} (référence à comparer : {REFERENCE_LANG}/)"
        for lang, domain, status in file_parity
    )

    # c./d./e. Par fichier-domaine, TOUTES langues (y compris la référence,
    # pour ses propres valeurs vides — un trou dans la référence reste un
    # trou) : clés divergentes DANS LES DEUX SENS + valeurs vides + (info)
    # valeurs identiques. Un domaine absent de la référence (déjà signalé
    # en b, "en trop") n'a rien à comparer clé à clé : sauté ici.
    per_file = []  # dicts : lang, domain, missing, extra, empty, identical

    # Clés vides dans TOUTES les langues qui ont ce domaine : silence voulu
    # (voir docstring), exclu des valeurs vides signalées.
    intentionally_empty = {}
    for domain in ref_domains:
        datas = [
            per_lang_files[lang][domain]["data"]
            for lang in languages
            if domain in per_lang_files[lang] and per_lang_files[lang][domain]["data"] is not None
        ]
        keys = set.intersection(*(set(k for k, v in data.items() if is_empty(v)) for data in datas)) if datas else set()
        intentionally_empty[domain] = keys

    for lang in languages:
        for domain, info in per_lang_files[lang].items():
            if info["data"] is None:
                continue  # JSON invalide, déjà signalé plus haut

            empty = sorted(k for k, v in info["data"].items() if is_empty(v) and k not in intentionally_empty.get(domain, set()))
            unsorted = list(info["data"]) != sorted(info["data"])
            mistyped = sorted(k for k, v in info["data"].items() if typeset(lang, v) != v)
            quoted = sorted(k for k, v in info["data"].items() if has_straight_quote(v))

            missing, extra, identical = [], [], []
            if lang != REFERENCE_LANG:
                ref_info = ref_files.get(domain)
                if ref_info is not None and ref_info["data"] is not None:
                    ref_data, lang_data = ref_info["data"], info["data"]
                    ref_keys, lang_keys = set(ref_data.keys()), set(lang_data.keys())
                    missing = sorted(ref_keys - lang_keys)
                    extra = sorted(lang_keys - ref_keys)
                    identical = sorted(
                        k for k in (ref_keys & lang_keys)
                        if ref_data[k] == lang_data[k] and not is_empty(ref_data[k])
                    )

            if missing or extra or empty or identical or unsorted or mistyped or quoted:
                per_file.append({
                    "lang": lang, "domain": domain,
                    "missing": missing, "extra": extra,
                    "empty": empty, "identical": identical,
                    "unsorted": unsorted, "mistyped": mistyped, "quoted": quoted,
                })

            label = rel_label(lang, domain)
            problems.extend(f'{label} : traduction manquante pour "{k}" (présente dans {REFERENCE_LANG})' for k in missing)
            problems.extend(f'{label} : clé orpheline "{k}" (absente de {REFERENCE_LANG})' for k in extra)
            problems.extend(f'{label} : valeur vide pour "{k}"' for k in empty)
            if unsorted:
                problems.append(f"{label} : clés non triées (lancer avec --sort)")
            problems.extend(f'{label} : espace ordinaire avant ou dans une ponctuation pour "{k}" (lancer avec --sort)' for k in mistyped)
            problems.extend(f'{label} : guillemets droits pour "{k}" (« » en français, “ ” en anglais)' for k in quoted)

    return counts, parse_errors, file_parity, per_file, problems


def render_report(languages, counts, parse_errors, file_parity, per_file, problems, verbose):
    """Construit le TEXTE du rapport, GÉNÉRAL -> PARTICULIER (lecture
    linéaire, voir consigne) : verdict d'abord (on sait immédiatement s'il
    faut creuser), détail ensuite. Retourne une liste de lignes."""
    timestamp = datetime.now().astimezone().isoformat(timespec="seconds")
    ok = len(problems) == 0

    lines = [
        f"Rapport de parité i18n — {timestamp}",
        f"Langue de référence : {REFERENCE_LANG}",
        "Tout est synchrone." if ok else f"{len(problems)} divergence(s) trouvée(s).",
        "",
    ]

    if parse_errors:
        lines.append("--- Fichiers JSON invalides (bloquant) ---")
        for label, error in parse_errors:
            lines.append(f"  {label} : {error}")
        lines.append("")

    lines.append("--- Comptage par langue ---")
    for lang in languages:
        domain_count = len([d for d in Path(I18N_ROOT / lang).glob("*.json")])
        lines.append(f"  {lang} : {counts[lang]} clé(s) au total, {domain_count} fichier(s) de domaine")
    lines.append("")

    lines.append("--- Parité de fichiers (domaines) ---")
    if file_parity:
        for lang, domain, status in file_parity:
            lines.append(f"  {rel_label(lang, domain)} : {status}")
    else:
        lines.append(f"  Tous les domaines de {REFERENCE_LANG}/ sont présents dans chaque langue.")
    lines.append("")

    lines.append("--- Divergences par fichier (clés manquantes/orphelines, valeurs vides, ordre) ---")
    # per_file peut contenir des sections qui n'ont QUE des valeurs
    # identiques (voir "identical" ci-dessous, ex. un nom propre légitimement
    # pareil dans les deux langues) — jamais une divergence en soi, donc
    # jamais suffisant pour éviter le repli "Aucune." ici.
    divergent_sections = [s for s in per_file if s["missing"] or s["extra"] or s["empty"] or s["unsorted"] or s["mistyped"] or s["quoted"]]
    if divergent_sections:
        for section in divergent_sections:
            lines.append(f'  {rel_label(section["lang"], section["domain"])}')
            for k in section["missing"]:
                lines.append(f'    manquante : "{k}"')
            for k in section["extra"]:
                lines.append(f'    orpheline : "{k}"')
            for k in section["empty"]:
                lines.append(f'    valeur vide : "{k}"')
            if section["unsorted"]:
                lines.append("    clés non triées par ordre alphabétique (lancer avec --sort)")
            for k in section["mistyped"]:
                lines.append(f'    espace ordinaire avant ou dans une ponctuation : "{k}" (lancer avec --sort)')
            for k in section["quoted"]:
                lines.append(f'    guillemets droits : "{k}" (« » en français, “ ” en anglais)')
    else:
        lines.append("  Aucune.")
    lines.append("")

    if verbose:
        lines.append("--- Valeurs identiques à la référence (indicatif, --verbose — n'affecte pas le verdict) ---")
        any_identical = any(section["identical"] for section in per_file)
        if any_identical:
            for section in per_file:
                if not section["identical"]:
                    continue
                lines.append(f'  {rel_label(section["lang"], section["domain"])}')
                for k in section["identical"]:
                    lines.append(f'    identique : "{k}"')
        else:
            lines.append("  Aucune.")
        lines.append("")

    return lines


def main():
    # Console Windows pas toujours en UTF-8 par défaut : sans ça, les
    # accents s'afficheraient mal dans les messages stdout/stderr (le
    # FICHIER de rapport, lui, est toujours écrit en UTF-8 correct — voir
    # plus bas). reconfigure() existe depuis Python 3.7, stdlib pure — même
    # patron que tools/build_audio_manifest.py.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Vérifie la parité des traductions i18n contre REFERENCE_LANG.")
    parser.add_argument("--verbose", action="store_true", help="ajoute la liste des valeurs identiques à la référence (indicatif, n'affecte pas le code de sortie)")
    parser.add_argument("--sort", action="store_true", help="réécrit les fichiers dont les clés ne sont pas triées ou dont la typographie est à reprendre, avant l'analyse")
    parser.add_argument("--output", default=str(DEFAULT_REPORT_PATH), help=f"chemin du rapport à écrire (défaut : {DEFAULT_REPORT_PATH})")
    args = parser.parse_args()

    if not I18N_ROOT.is_dir():
        print(f"check_i18n_parity: dossier introuvable : {I18N_ROOT}", file=sys.stderr)
        return 2

    languages = discover_languages(I18N_ROOT)
    if REFERENCE_LANG not in languages:
        print(f'check_i18n_parity: langue de référence "{REFERENCE_LANG}" absente de {I18N_ROOT}.', file=sys.stderr)
        return 2

    per_lang_files = {lang: load_domain_files(I18N_ROOT / lang) for lang in languages}
    if args.sort:
        for label in sort_files(per_lang_files):
            print(f"Trié : {label}")

    counts, parse_errors, file_parity, per_file, problems = analyze(languages, per_lang_files)
    lines = render_report(languages, counts, parse_errors, file_parity, per_file, problems, args.verbose)

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")

    ok = len(problems) == 0
    print(("Tout est synchrone." if ok else f"{len(problems)} divergence(s) trouvée(s).") + f" Rapport : {output_path}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
