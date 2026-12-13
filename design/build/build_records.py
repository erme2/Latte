#!/usr/bin/env python3
"""Generate design/latte-records.figcraft: the map-driven tables index, record list and record form.

Usage:  python3 design/build/build_records.py > records.jsonl
        figcraft-cli run records.jsonl --out design/latte-records.figcraft

It reuses the v2 (Focused) building blocks and Theme variables from build_design.py, so the
screens sit in the same design system as latte-cpanel.figcraft.

Pages:
- Desktop (1440 wide): All tables, Customers list, Edit customer. Light on the left, dark on the right.
- Mobile (390 wide): the same three screens, light and dark.
- Map to UI: which part of a table map drives each part of the screens.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_design as bd  # noqa: E402

F, T, S, icon = bd.F, bd.T, bd.S, bd.icon

bd.TOKENS.update({
    "warning": ("#B54708", "#FDB022"),
    "warningSoft": ("#FFFAEB", "#3A2C12"),
    "rowHover": ("#F0F5FA", "#1C2E40"),
})
bd.ICONS.update({
    "home": ["M3 10.5L12 3l9 7.5", "M5 9v11h5v-6h4v6h5V9"],
    "chevronRight": ["M9 6l6 6-6 6"],
    "chevronsLeft": ["M11 17l-5-5 5-5", "M18 17l-5-5 5-5"],
    "chevronsRight": ["M13 7l5 5-5 5", "M6 7l5 5-5 5"],
    "plus": ["M12 5v14", "M5 12h14"],
    "sort": ["M8 5v14", "M5 8l3-3 3 3", "M16 19V5", "M13 16l3 3 3-3"],
    "sortDown": ["M12 5v14", "M7 14l5 5 5-5"],
    "eye": ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z", "M12 9A3 3 0 1 0 12 15A3 3 0 1 0 12 9"],
    "pencil": ["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"],
    "more": ["M5 11A1 1 0 1 0 5 13A1 1 0 1 0 5 11", "M12 11A1 1 0 1 0 12 13A1 1 0 1 0 12 11",
             "M19 11A1 1 0 1 0 19 13A1 1 0 1 0 19 11"],
    "table": ["M4 5h16v14H4z", "M4 10h16", "M10 10v9"],
    "lock": ["M6 11h12v9H6z", "M8 11V8a4 4 0 0 1 8 0v3"],
    "filter": ["M4 5h16l-6 8v6l-4-2v-4z"],
})

TONES = {"success": ("successSoft", "success"), "danger": ("dangerSoft", "danger"),
         "warning": ("warningSoft", "warning"), "neutral": ("bg", "muted")}
STATUS_TONE = {"Active": "success", "Inactive": "danger", "Pending": "warning"}

TABLES = [  # label, map name, ui.help or description, source, records (pagination.total), map version
    ("Customers", "customers", "People and companies who buy from Acme.", "app", "1,284", "v4"),
    ("Products", "products", "Things for sale.", "app", "312", "v2"),
    ("Orders", "orders", "Every order, from cart to delivery.", "app", "8,940", "v7"),
    ("Invoices", "invoices", "Bills sent to customers.", "app", "7,415", "v3"),
    ("Suppliers", "suppliers", "Where stock comes from.", "app", "46", "v1"),
    ("Categories", "categories", "How products are grouped in the shop.", "app", "18", "v1"),
]
CUSTOMERS = [
    ("Mara Lopez", "mara@example.com", "+44 7911 123456", "UK", "2 Nov 2026", "Active"),
    ("Tom Reilly", "tom@example.com", "+1 (646) 555-7788", "USA", "28 Oct 2026", "Active"),
    ("Priya Shah", "priya@example.com", "+91 98200 12345", "India", "14 Oct 2026", "Pending"),
    ("Jonas Berg", "jonas@example.com", "+49 176 1234567", "Germany", "9 Oct 2026", "Active"),
    ("Aisha Khan", "aisha@example.com", "+971 50 123 4567", "UAE", "2 Oct 2026", "Inactive"),
    ("Luca Ferri", "luca@example.com", "+39 333 123 4567", "Italy", "28 Sep 2026", "Active"),
    ("Emma Wilson", "emma@example.com", "+61 412 345 678", "Australia", "21 Sep 2026", "Pending"),
    ("Hugo Martin", "hugo@example.com", "+33 6 12 34 56 78", "France", "15 Sep 2026", "Active"),
]
NAV = [
    ("Workspace", ["Dashboard", "All tables"]),
    ("Tables", ["Customers", "Products", "Orders", "Invoices"]),
    ("Admin", ["Members", "Maps", "Settings"]),
]


# ---------------------------------------------------------------- shell
def sidebar(parent, active):
    side = F(parent, "Menu", layout="vertical", w=224, fill="surface", stroke="border", strokeWeight=1,
             padding=[20, 12, 20, 12], gap=2, sV="fill")
    brand = F(side, "Brand", layout="horizontal", padding=[0, 8, 16, 8], sH="fill")
    bd.logo(brand, 124)
    for group, items in NAV:
        label = F(side, f"group/{group}", layout="horizontal", padding=[12, 8, 4, 8], sH="fill")
        T(label, group.upper(), 11, "semibold", "muted")
        for item in items:
            on = item == active
            row = F(side, f"menu/{item}", layout="horizontal", h=36, padding=[0, 10, 0, 10], gap=10,
                    cornerRadius=8, fill="accentSoft" if on else None, crossAlign="center", sH="fill")
            if group == "Tables" or item == "All tables":
                icon(row, "table", 16, "accent" if on else "muted")
            T(row, item, 14, "semibold" if on else "regular", "accent" if on else "text")


def breadcrumb(parent, trail, action=None):
    bar = F(parent, "Breadcrumb", layout="horizontal", mainAlign="spaceBetween", crossAlign="center", sH="fill")
    path = F(bar, "Trail", layout="horizontal", gap=6, crossAlign="center")
    icon(path, "home", 16, "muted")
    for i, step in enumerate(trail):
        last = i == len(trail) - 1
        T(path, step, 13, "semibold" if last else "regular", "textStrong" if last else "muted")
        if not last:
            icon(path, "chevronRight", 14, "muted")
    if action:
        link = F(bar, f"action/{action}", layout="horizontal", gap=6, crossAlign="center")
        icon(link, "plus", 16, "accent")
        T(link, action, 14, "semibold", "accent")


def content(parent, name, compact=False):
    return F(parent, name, layout="vertical", gap=16, padding=16 if compact else 28, sH="fill", sV="fill")


def card(parent, name, compact=False):
    return F(parent, name, layout="vertical", fill="surface", stroke="border", strokeWeight=1, cornerRadius=12,
             sH="fill", clip=True)


def card_header(parent, title, count, compact=False):
    head = F(parent, "Card header", layout="vertical" if compact else "horizontal", gap=12,
             padding=[16, 16, 12, 16] if compact else [18, 20, 14, 20], mainAlign="spaceBetween",
             crossAlign="min" if compact else "center", sH="fill")
    left = F(head, "Title", layout="horizontal", gap=8, crossAlign="center")
    T(left, title, 18, "bold", "textStrong")
    pill(left, count, "neutral")
    tools = F(head, "Tools", layout="horizontal", gap=8, crossAlign="center", sH="fill" if compact else "hug")
    return tools


def pill(parent, label, tone):
    fill, color = TONES[tone]
    p = F(parent, f"pill/{label}", layout="horizontal", padding=[3, 10, 3, 10], cornerRadius=999, fill=fill,
          crossAlign="center")
    T(p, label, 12, "semibold", color)


def select_box(parent, label, w=None):
    box = F(parent, f"select/{label}", layout="horizontal", h=36, w=w, padding=[0, 10, 0, 12], gap=8,
            fill="surface", stroke="border", strokeWeight=1, cornerRadius=8, crossAlign="center",
            mainAlign="spaceBetween")
    T(box, label, 14, "regular", "text")
    icon(box, "chevronDown", 16, "muted")


def search(parent, placeholder, w=None):
    box = F(parent, "Search", layout="horizontal", w=w, h=36, fill="surface", stroke="border", strokeWeight=1,
            cornerRadius=8, padding=[0, 10, 0, 10], gap=8, crossAlign="center", sH="fixed" if w else "fill")
    icon(box, "search", 16, "muted")
    T(box, placeholder, 14, "regular", "muted")


def check(parent, checked=False):
    box = F(parent, "checkbox", layout="horizontal", w=18, h=18, cornerRadius=5,
            fill="accentStrong" if checked else "surface", stroke="accentStrong" if checked else "border",
            strokeWeight=1, mainAlign="center", crossAlign="center")
    if checked:
        icon(box, "check", 12, "accentText")


def icon_button(parent, key, name, tone="neutral"):
    b = F(parent, f"button/{name}", layout="horizontal", w=32, h=32, cornerRadius=8,
          fill="accentSoft" if tone == "accent" else "bg", mainAlign="center", crossAlign="center")
    icon(b, key, 16, "accent" if tone == "accent" else "text")


def cell(row, w, name):
    return F(row, f"cell/{name}", layout="horizontal", gap=8, crossAlign="center", w=w,
             sH="fill" if w is None else "fixed")


def head_cell(row, label, w, sort=None):
    """sort: None (not sortable), 'on' (sortable) or 'active' (current sort, descending)."""
    c = cell(row, w, label)
    T(c, label, 12, "semibold", "accent" if sort == "active" else "muted")
    if sort == "on":
        icon(c, "sort", 14, "muted")
    elif sort == "active":
        icon(c, "sortDown", 14, "accent")


def avatar(parent, name):
    initials = "".join(part[0] for part in name.split()[:2])
    a = F(parent, "avatar", layout="horizontal", w=28, h=28, cornerRadius=14, fill="accentSoft",
          mainAlign="center", crossAlign="center")
    T(a, initials, 11, "semibold", "accent")


def footer(parent, shown, compact=False, pages=6):
    bar = F(parent, "Pagination", layout="horizontal", gap=8, crossAlign="center", mainAlign="spaceBetween",
            padding=[12, 16, 12, 16] if compact else [14, 20, 14, 20], sH="fill")
    T(bar, f"Page 1 of {pages}" if compact else shown, 13, "regular", "muted")
    controls = F(bar, "Controls", layout="horizontal", gap=6, crossAlign="center")

    def page(label=None, key=None, active=False, disabled=False):
        b = F(controls, f"page/{label or key}", layout="horizontal", w=32, h=32, cornerRadius=8,
              fill="accentStrong" if active else "surface", stroke=None if active else "border", strokeWeight=1,
              mainAlign="center", crossAlign="center")
        if key:
            icon(b, key, 16, "muted" if disabled else "text")
        else:
            T(b, label, 13, "semibold", "accentText" if active else "text")

    if not compact:
        page(key="chevronsLeft", disabled=True)
    page(key="chevronLeft", disabled=True)
    if not compact:
        for n in ("1", "2", "3")[:pages]:
            page(n, active=n == "1")
        if pages > 3:
            T(controls, "…", 13, "regular", "muted")
            page(str(pages))
    page(key="chevronRight", disabled=pages == 1)
    if not compact:
        page(key="chevronsRight", disabled=pages == 1)


# ---------------------------------------------------------------- screens
def tables_screen(parent, compact=False):
    c = content(parent, "All tables", compact)
    breadcrumb(c, ["Home", "All tables"])
    box = card(c, "Tables card")
    tools = card_header(box, "All tables", "6 mapped", compact)
    if compact:
        search(tools, "Search tables")
    else:
        select_box(tools, "All sources")
        search(tools, "Search tables", w=260)
    if compact:
        for name, sql, desc, source, records, version in TABLES:
            row = F(box, f"row/{name}", layout="horizontal", padding=[12, 16, 12, 16], gap=12, crossAlign="center",
                    stroke="border", strokeWeight=1, sH="fill")
            ic = F(row, "icon", layout="horizontal", w=36, h=36, cornerRadius=8, fill="accentSoft",
                   mainAlign="center", crossAlign="center")
            icon(ic, "table", 18, "accent")
            text = F(row, "Table", layout="vertical", gap=2, sH="fill")
            T(text, name, 14, "semibold", "textStrong")
            T(text, f"{records} records · {source}/{sql}", 13, "regular", "muted")
            icon(row, "chevronRight", 18, "muted")
        footer(box, "", compact=True, pages=1)
        return
    cols = [("Table", None, "on"), ("Description", 340, None), ("Source", 90, None), ("Records", 110, None),
            ("Map", 80, None), ("", 96, None)]
    header = F(box, "Header", layout="horizontal", padding=[10, 20, 10, 20], gap=16, fill="bg", sH="fill")
    for label, w, sort in cols:
        head_cell(header, label, w, sort)
    for i, (name, sql, desc, source, records, version) in enumerate(TABLES):
        row = F(box, f"row/{name}", layout="horizontal", padding=[12, 20, 12, 20], gap=16, crossAlign="center",
                stroke="border", strokeWeight=1, sH="fill", fill="rowHover" if i == 0 else None)
        c1 = cell(row, None, "table")
        ic = F(c1, "icon", layout="horizontal", w=32, h=32, cornerRadius=8, fill="accentSoft", mainAlign="center",
               crossAlign="center")
        icon(ic, "table", 16, "accent")
        text = F(c1, "Name", layout="vertical", gap=1)
        T(text, name, 14, "semibold", "textStrong")
        T(text, f"{source}/{sql}", 12, "regular", "muted")
        T(cell(row, 340, "description"), desc, 14, "regular", "text")
        pill(cell(row, 90, "source"), source, "neutral")
        T(cell(row, 110, "records"), records, 14, "regular", "text")
        T(cell(row, 80, "version"), version, 14, "regular", "muted")
        act = cell(row, 96, "actions")
        open_btn = F(act, "button/Open", layout="horizontal", h=32, padding=[0, 10, 0, 12], gap=4, cornerRadius=8,
                     fill="accentSoft" if i == 0 else "surface", stroke=None if i == 0 else "border", strokeWeight=1,
                     crossAlign="center")
        T(open_btn, "Open", 13, "semibold", "accent")
        icon(open_btn, "chevronRight", 14, "accent")
    footer(box, "Showing 1 to 6 of 6 tables", pages=1)


def records_screen(parent, compact=False):
    c = content(parent, "Customers", compact)
    breadcrumb(c, ["Home", "All tables", "Customers"], action=None if compact else "New customer")
    box = card(c, "Records card")
    tools = card_header(box, "Customers", "1,284 records", compact)
    if compact:
        select_box(tools, "All status")
        search(tools, "Search")
    else:
        select_box(tools, "All status", w=140)
        select_box(tools, "All countries", w=160)
        search(tools, "Search customers", w=260)
    if compact:
        for name, email, _, _, _, status in CUSTOMERS[:7]:
            row = F(box, f"row/{name}", layout="horizontal", padding=[12, 16, 12, 16], gap=12, crossAlign="center",
                    stroke="border", strokeWeight=1, sH="fill")
            avatar(row, name)
            text = F(row, "Record", layout="vertical", gap=1, sH="fill")
            T(text, name, 14, "semibold", "textStrong")
            T(text, email, 13, "regular", "muted")
            pill(row, status, STATUS_TONE[status])
            icon(row, "chevronRight", 18, "muted")
        footer(box, "", compact=True)
        return
    cols = [("Name", None, "on"), ("Email", 230, "on"), ("Phone", 170, None), ("Country", 110, "on"),
            ("Created", 120, "active"), ("Status", 100, "on"), ("Actions", 80, None)]
    header = F(box, "Header", layout="horizontal", padding=[10, 20, 10, 20], gap=16, fill="bg",
               crossAlign="center", sH="fill")
    check(cell(header, 18, "select"))
    for label, w, sort in cols:
        head_cell(header, label, w, sort)
    for i, (name, email, phone, country, created, status) in enumerate(CUSTOMERS):
        hover = i == 1
        row = F(box, f"row/{name}", layout="horizontal", padding=[10, 20, 10, 20], gap=16, crossAlign="center",
                stroke="border", strokeWeight=1, sH="fill", fill="rowHover" if hover else None)
        check(cell(row, 18, "select"), checked=hover)
        c1 = cell(row, None, "name")
        avatar(c1, name)
        T(c1, name, 14, "semibold", "textStrong")
        T(cell(row, 230, "email"), email, 14, "regular", "text")
        T(cell(row, 170, "phone"), phone, 14, "regular", "text")
        T(cell(row, 110, "country"), country, 14, "regular", "text")
        T(cell(row, 120, "created"), created, 14, "regular", "muted")
        pill(cell(row, 100, "status"), status, STATUS_TONE[status])
        act = cell(row, 80, "actions")
        icon_button(act, "pencil", "Edit", tone="accent" if hover else "neutral")
        icon_button(act, "more", "More")
    footer(box, "Showing 1 to 8 of 1,284 entries")


def label_text(parent, text, w=None, required=False):
    box = F(parent, f"label/{text}", layout="horizontal", gap=2, w=w, sH="fixed" if w else "hug")
    T(box, text, 13, "semibold", "text")
    if required:
        T(box, "*", 13, "semibold", "danger")


def control(parent, value=None, placeholder=None, select=False, error=False, tall=False, locked=False, w=None):
    box = F(parent, "input", layout="horizontal", h=80 if tall else 40, w=w, padding=[0, 12, 0, 12],
            fill="bg" if locked else "surface", stroke="danger" if error else "border", strokeWeight=1,
            cornerRadius=8, mainAlign="spaceBetween", crossAlign="min" if tall else "center",
            sH="fixed" if w else "fill")
    if tall:
        pad = F(box, "pad", layout="vertical", padding=[10, 0, 0, 0], sH="fill")
        T(pad, value, 14, "regular", "textStrong", fill_width=True)
    else:
        T(box, value or placeholder, 14, "regular", "muted" if (locked or not value) else "textStrong")
    if select:
        icon(box, "chevronDown", 16, "muted")
    if locked:
        icon(box, "lock", 14, "muted")
    return box


def vfield(parent, label, value=None, w=None, required=False, hint=None, error=None, **kw):
    """Vertical field: label above the control. w=None fills the row."""
    group = F(parent, f"field/{label}", layout="vertical", gap=6, w=w, sH="fixed" if w else "fill")
    label_text(group, label, required=required)
    control(group, value, error=bool(error), **kw)
    if error:
        T(group, error, 13, "regular", "danger", fill_width=True)
    elif hint:
        T(group, hint, 13, "regular", "muted", fill_width=True)


def hfield(parent, label, build, required=False, hint=None, compact=False, top=10):
    """Horizontal field: label on the left (160px), control on the right. Stacks on phone."""
    row = F(parent, f"field/{label}", layout="vertical" if compact else "horizontal", gap=6 if compact else 24,
            crossAlign="min", sH="fill")
    lab = F(row, "label", layout="horizontal", padding=[0 if compact else top, 0, 0, 0], w=None if compact else 160)
    label_text(lab, label, required=required)
    right = F(row, "control", layout="vertical", gap=8, sH="fill")
    build(right)
    if hint:
        T(right, hint, 13, "regular", "muted", fill_width=True)


def radio(parent, label, on=False, disabled=False):
    r = F(parent, f"radio/{label}", layout="horizontal", gap=10, crossAlign="center")
    dot = F(r, "dot", layout="horizontal", w=18, h=18, cornerRadius=9, fill="accentStrong" if on else "surface",
            stroke="accentStrong" if on else "border", strokeWeight=1, mainAlign="center", crossAlign="center")
    if on:
        F(dot, "inner", w=6, h=6, cornerRadius=3, fill="surface")
    T(r, label, 14, "regular", "muted" if disabled else "text")


def checkbox(parent, label, on):
    r = F(parent, f"checkbox/{label}", layout="horizontal", gap=10, crossAlign="center")
    check(r, on)
    T(r, label, 14, "regular", "text")


def section(parent, title, description, layout_note, compact=False):
    s = F(parent, f"section/{title}", layout="vertical", fill="surface", stroke="border", strokeWeight=1,
          cornerRadius=12, sH="fill", clip=True)
    head = F(s, "Section header", layout="horizontal", padding=[14, 16, 14, 16] if compact else [16, 20, 16, 20],
             mainAlign="spaceBetween", crossAlign="center", stroke="border", strokeWeight=1, sH="fill")
    text = F(head, "Title", layout="vertical", gap=2, sH="fill")
    T(text, title, 16, "semibold", "textStrong")
    T(text, description, 13, "regular", "muted", fill_width=True)
    body = F(s, "Section body", layout="vertical", gap=16, padding=16 if compact else 20, sH="fill")
    return body


def row_of(parent, compact):
    return parent if compact else F(parent, "Row", layout="horizontal", gap=16, sH="fill", crossAlign="min")


def edit_screen(parent, compact=False):
    c = content(parent, "Edit customer", compact)
    if not compact:
        breadcrumb(c, ["Home", "All tables", "Customers", "Mara Lopez"])
    head = F(c, "Heading", layout="horizontal", mainAlign="spaceBetween", crossAlign="center", sH="fill")
    t = F(head, "Title", layout="horizontal", gap=10, crossAlign="center")
    avatar(t, "Mara Lopez")
    T(t, "Edit customer", 22 if compact else 24, "bold", "textStrong")
    if not compact:
        T(head, "Record #1042 · updated 2 Nov 2026 by Admin", 13, "regular", "muted")
    email_error = "Email is already used by another customer."

    # Group 1: vertical layout, fields in a grid (half and third widths).
    body = section(c, "Profile", "Who the customer is.", "Vertical · 2 columns", compact)
    r = row_of(body, compact)
    vfield(r, "Full name", "Mara Lopez", required=True)
    vfield(r, "Email", "mara@acme.example", required=True, error=email_error)
    r = row_of(body, compact)
    vfield(r, "Phone", "+44 7911 123456")
    vfield(r, "Country", "United Kingdom", select=True)
    vfield(body, "Address", "12 Harbour Street", hint="Street and number.")
    r = row_of(body, compact)
    vfield(r, "City", "Bristol")
    vfield(r, "Postcode", "BS1 4RN", w=None if compact else 180)
    vfield(r, "Created", "14 Mar 2025", w=None if compact else 180, locked=True)

    # Group 2: horizontal layout, label on the left.
    body = section(c, "Account", "Status, plan and contact preferences.", "Horizontal", compact)

    def status_radios(p):
        rr = F(p, "Options", layout="horizontal" if not compact else "vertical", gap=20 if not compact else 10)
        radio(rr, "Active", on=True)
        radio(rr, "Pending")
        radio(rr, "Inactive")

    hfield(body, "Status", status_radios, required=True, compact=compact, top=0)
    hfield(body, "Plan", lambda p: control(p, "Pro", select=True), compact=compact)
    hfield(body, "Notes", lambda p: control(p, "Prefers email contact. Renewal due in March.", tall=True),
           hint="Visible to admins only.", compact=compact)

    def prefs(p):
        checkbox(p, "Send invoices by email", True)
        checkbox(p, "Subscribe to the newsletter", False)

    hfield(body, "Contact", prefs, compact=compact, top=0)

    bar = F(c, "Actions", layout="horizontal", gap=8, crossAlign="center", mainAlign="spaceBetween", sH="fill",
            padding=[14, 16, 14, 16] if compact else [14, 20, 14, 20], fill="surface", stroke="border",
            strokeWeight=1, cornerRadius=12)
    left = F(bar, "Main actions", layout="horizontal", gap=8, crossAlign="center")
    bd.button(left, "Save changes")
    bd.button(left, "Cancel", primary=False)
    danger = F(bar, "button/Delete", layout="horizontal", h=36, padding=[0, 14, 0, 14], cornerRadius=8,
               fill="surface", stroke="danger", strokeWeight=1, crossAlign="center")
    T(danger, "Delete", 14, "semibold", "danger")


# ---------------------------------------------------------------- map notes
# Status: Existing = in Pane's ui contract (docs/map-ui.md) and drawn by Latte on main.
# Latte = Pane already serves it; only Latte's renderer changes. New key = Pane's ui contract and Latte both change.
MAP_NOTES = [
    ("Menu (sidebar, phone menu)", [
        ("Items", "The maps menu in GET /api/v1/maps: one item per menu row. Nothing in the sidebar is "
                  "hard-coded.", "Existing"),
        ("Label, icon, order", "Menu item label, icon and position.", "Existing"),
        ("Groups", "Items with a parent sit under it (Workspace, Tables, Admin), one level deep.", "Existing"),
        ("Table entries", "Target type table (source + table): opens that table's record list.", "Existing"),
        ("Function entries", "Target type function (dashboard, members), shown only when the function is on.",
         "Existing"),
        ("Hidden items", "Left out, with their children, when the function is off or the caller can't see the "
                         "table. Tables with ui.admin are for administrators only.", "Existing"),
        ("All tables", "A menu item with the function target records. Latte serves the tables index at "
                       "/records, so Pane needs no new function.", "Latte"),
    ]),
    ("All tables", [
        ("Rows", "The tables in GET /api/v1/maps that the caller can see. Unmapped tables never appear; "
                 "system maps (admins only) are left out.", "Latte"),
        ("Name, description", "Table ui.label (else the map name) and ui.help (else the map description).",
         "Latte"),
        ("Source", "The map source; the dropdown filters by it.", "Latte"),
        ("Records", "GET /crud/{table}?count=only, read from pagination.total. One request per row.", "Latte"),
        ("Map", "The table map version from the bootstrap.", "Latte"),
    ]),
    ("Record list", [
        ("Columns, labels", "ui.list.columns in order; field ui.label, else the field name. Hidden fields "
                            "never appear.", "Existing"),
        ("Sort arrows", "Field sortable; first sort from ui.list.default_sort (-created_at = descending).",
         "Existing"),
        ("Search", "The q parameter (Pane#249); ui.list.search names the fields it looks in.", "Existing"),
        ("Filter dropdowns", "ui.list.filters: one dropdown per field, sent as filter[field]=value. Choices "
                             "from the field's ui.options (booleans: Yes / No).", "New key"),
        ("Page size", "ui.list.page_size and ui.list.max_page_size; Pane's default is 25.", "Latte"),
        ("Pagination", "First, previous, numbered, next and last pages from pagination.total.", "Latte"),
        ("Status pills", "Field ui.widget status. Colour per value from field ui.tones "
                         "{value: success | warning | danger | neutral}; neutral when not listed.", "New key"),
        ("Avatar", "Field ui.widget avatar on the first column: initials beside the value.", "Latte"),
        ("Row actions", "Edit opens the form. More holds Delete (confirmed, as today) and later actions; "
                        "only shown when the caller may write.", "Latte"),
        ("Select boxes", "Bulk delete for administrators: one DELETE per row, then a summary.", "Latte"),
    ]),
    ("Record form", [
        ("Sections", "ui.groups [{label, fields}] in order; fields in no group come first.", "Existing"),
        ("Section text, layout", "Group description, and layout vertical (label above, default) or "
                                 "horizontal (label on the left).", "New key"),
        ("Field width", "Field ui.width full | half | third in vertical sections; full on phones.", "New key"),
        ("Choice widgets", "Field ui.widget select or radio with ui.options [{value, label}]; toggle or "
                           "checkbox for booleans.", "New key"),
        ("Required *", "Field nullable false.", "Latte"),
        ("Help text", "Field ui.help.", "Existing"),
        ("Read-only, lock", "Primary key on edit and computed fields: shown greyed with a lock.", "Latte"),
        ("Inline errors", "Pane's field errors (400 data.errors, 422 fields) next to the field.", "Existing"),
        ("Delete", "In the form footer, with the same confirmation as the list.", "Latte"),
    ]),
]


def notes_page():
    frame = F(None, "Map to UI", layout="vertical", w=1200, x=0, y=0, fill="bg", padding=40, gap=28)
    S("variable.setMode", {"ids": [frame], "collection": "Theme", "mode": "Light"}, ref=False)
    head = F(frame, "Heading", layout="vertical", gap=4, sH="fill")
    T(head, "Map to UI", 28, "bold", "textStrong")
    T(head, "Every screen is generated from the maps tables: the menu from the maps menu, the tables index "
            "from the table maps, and each list and form from one table's map and its ui part. Latte has no "
            "per-table screens. Existing: in Pane's ui contract (docs/map-ui.md) and drawn by Latte today. "
            "Latte: Pane already serves it, only Latte's renderer changes. New key: Pane's ui contract and "
            "Latte both change.", 15, "regular", "muted",
      fill_width=True)
    for screen_name, rows in MAP_NOTES:
        box = card(frame, f"notes/{screen_name}")
        h = F(box, "Header", layout="horizontal", padding=[14, 20, 14, 20], fill="bg", sH="fill")
        T(h, screen_name, 16, "semibold", "textStrong")
        for part, source, status in rows:
            r = F(box, f"note/{part}", layout="horizontal", padding=[12, 20, 12, 20], gap=16, stroke="border",
                  strokeWeight=1, crossAlign="center", sH="fill")
            T(cell(r, 200, "part"), part, 14, "semibold", "textStrong")
            T(r, source, 14, "regular", "text", fill_width=True)
            pc = cell(r, 140, "status")
            pill(pc, status, {"Existing": "success", "Latte": "neutral"}.get(status, "warning"))


# ---------------------------------------------------------------- pages
SCREENS = [("All tables", tables_screen, "All tables", 900),
           ("Customers", records_screen, "Customers", 900),
           ("Edit customer", edit_screen, "Customers", 1180)]


def desktop_page():
    y = 0
    for label, build, active, h in SCREENS:
        for mode, x in (("Light", 0), ("Dark", 1520)):
            frame = bd.screen(f"Desktop / {mode} / {label}", x, y, 1440, h, mode)
            sidebar(frame, active)
            main = F(frame, "Main", layout="vertical", sH="fill", sV="fill", fill="bg")
            bd.topbar(main)
            build(main)
        y += h + 60


def mobile_page():
    heights = {"All tables": 844, "Customers": 844, "Edit customer": 1640}
    y = 0
    for label, build, _, _ in SCREENS:
        h = heights[label]
        for mode, x in (("Light", 0), ("Dark", 430)):
            frame = bd.screen(f"Mobile / {mode} / {label}", x, y, 390, h, mode)
            page = F(frame, "Screen", layout="vertical", sH="fill", sV="fill", fill="bg")
            bd.topbar(page, compact=True, back=label != "All tables")
            build(page, compact=True)
        y += h + 60


def main():
    bd.setup_variables()
    S("page.rename", {"name": "Desktop"}, ref=False)
    desktop_page()
    mobile = S("page.add", {"name": "Mobile"})
    S("page.select", {"id": mobile}, ref=False)
    mobile_page()
    notes = S("page.add", {"name": "Map to UI"})
    S("page.select", {"id": notes}, ref=False)
    notes_page()
    S("page.select", {"index": 0}, ref=False)
    for step in bd.steps:
        print(json.dumps(step, ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())
