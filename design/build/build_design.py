#!/usr/bin/env python3
"""Generate design/latte-cpanel.figcraft with FigCraft's command API.

Usage:  python3 design/build/build_design.py > latte.jsonl
        figcraft-cli run latte.jsonl --out design/latte-cpanel.figcraft

Latte's screens are generated from Pane maps (erme2/Latte#101), so this file is the design
system those screens are made of (Focused direction, erme2/Latte#91), not a set of fixed pages.
The customer list and edit form are worked examples of a generated screen.

The file has two pages:
- Desktop (1440x900): shell and menu, filters, record table, record form (sections and field
  widgets), dashboard tiles, and the empty, loading, error and rejected-save states.
  Light frames on the left, dark frames on the right.
- Mobile (390x844): the same blocks at phone width, light and dark.

Every colour is a variable in the Theme collection with two modes (Light, Dark), so a
screen switches theme by switching its mode. Colour values come from Latte's CSS tokens
in src/index.css; the dark values are derived for the same contrast.
"""
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

steps = []
_n = 0

MODES = ["Light", "Dark"]
# Light values match src/index.css (the Latte logo palette). Dark values are for the design
# only: the console has no dark theme yet.
TOKENS = {
    "bg": ("#F5F8FB", "#0F1B26"),
    "surface": ("#FFFFFF", "#172635"),
    "text": ("#2A4A66", "#C9D6E3"),
    "textStrong": ("#14395C", "#F1F6FB"),
    "muted": ("#566A80", "#94A6B8"),
    "border": ("#D6E0EA", "#2A3D50"),
    "accent": ("#2B6CA3", "#6AAEE6"),
    "accentStrong": ("#1F5685", "#9FD0F5"),  # src/index.css --accent-strong: primary buttons
    "accentText": ("#FFFFFF", "#0B1622"),
    "accentSoft": ("#E3EEF8", "#1E3A52"),
    "danger": ("#B42318", "#F97066"),
    "dangerSoft": ("#FEF3F2", "#3A1E22"),
    "success": ("#067647", "#47CD89"),
    "successSoft": ("#ECFDF3", "#12342A"),
}
FONT = "Inter"
STYLES = {"regular": "Regular", "semibold": "SemiBold", "bold": "Bold"}


def S(command, params, ref=True):
    global _n
    step = {"command": command, "params": params}
    name = None
    if ref:
        _n += 1
        name = f"n{_n}"
        step["as"] = name
    steps.append(step)
    return {"$ref": name} if name else None


def col(name):
    return {"$var": f"color/{name}"} if name else None


def setup_variables():
    S("variable.createCollection", {"name": "Theme", "modes": MODES}, ref=False)
    for key, (light, dark) in TOKENS.items():
        S("variable.create", {"collection": "Theme", "name": f"color/{key}", "type": "color",
                              "values": {"Light": light, "Dark": dark}}, ref=False)


def F(parent, name, layout=None, w=None, h=None, x=None, y=None, fill=None, stroke=None, **p):
    """A frame. Fill and stroke are variable names; sizing defaults to fixed when a size is given."""
    props = {}
    if layout:
        props["layout"] = layout
    for k in ("gap", "padding", "cornerRadius", "mainAlign", "crossAlign", "clip", "strokeWeight"):
        if k in p:
            props[k] = p[k]
    props["fill"] = col(fill)
    if stroke:
        props["stroke"] = col(stroke)
    props["sizingH"] = p.get("sH", "fixed" if w else "hug")
    props["sizingV"] = p.get("sV", "fixed" if h else "hug")
    params = {"type": "frame", "name": name, "props": props, "select": False}
    if parent is not None:
        params["parent"] = parent
    for key, value in (("width", w), ("height", h), ("x", x), ("y", y)):
        if value is not None:
            params[key] = value
    return S("node.create", params)


def T(parent, text, size=15, weight="regular", color="text", fill_width=False, name=None):
    props = {"fontFamily": FONT, "fontStyle": STYLES[weight], "fontSize": size, "fill": col(color)}
    if fill_width:
        props["sizingH"] = "fill"
        props["textAutoResize"] = "height"
    params = {"type": "text", "parent": parent, "text": text, "props": props, "select": False}
    if name:
        params["name"] = name
    return S("node.create", params)


def rect(parent, name, h, fill, radius=8):
    """A flat bar used for skeleton lines and dividers."""
    return F(parent, name, h=h, fill=fill, cornerRadius=radius, sH="fill")


def button(parent, label, primary=True):
    extra = {} if primary else {"stroke": "border", "strokeWeight": 1}
    b = F(parent, f"button/{label}", layout="horizontal", h=36, padding=[0, 16, 0, 16], cornerRadius=8,
          fill="accentStrong" if primary else "surface", crossAlign="center", **extra)
    T(b, label, 14, "semibold", "accentText" if primary else "text")
    return b


def status_pill(parent, label, active):
    pill = F(parent, f"status/{label}", layout="horizontal", padding=[3, 10, 3, 10], cornerRadius=999,
             fill="successSoft" if active else "bg", crossAlign="center")
    T(pill, label, 12, "semibold", "success" if active else "muted")


def screen(name, x, y, w, h, mode):
    frame = F(None, name, layout="horizontal", w=w, h=h, x=x, y=y, fill="bg")
    S("variable.setMode", {"ids": [frame], "collection": "Theme", "mode": mode}, ref=False)
    return frame


# ---------------------------------------------------------------- logo and icons
# The logo is the Latte wordmark (design/logo/latte-logo.svg). Its fills map to theme tokens:
# the letters use the navy text colour, and the cut-outs (the drop in the a, the small drop in
# the e) use the surface colour, so they read as holes on either theme.
SVG_NS = "{http://www.w3.org/2000/svg}"
LOGO_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "logo", "latte-logo.svg")
LOGO_FILLS = {"#14395C": "textStrong", "#F5F8FB": "surface"}
ICONS = {
    "menu": ["M4 6h16", "M4 12h16", "M4 18h16"],
    "chevronLeft": ["M15 18l-6-6 6-6"],
    "chevronDown": ["M6 9l6 6 6-6"],
    "check": ["M5 13l4 4L19 7"],
    "search": ["M11 4A7 7 0 1 0 11 18A7 7 0 1 0 11 4", "M21 21l-4.35-4.35"],
    "alert": ["M12 8v5", "M12 16.5v.5", "M12 3L2.5 20h19z"],
}
_num = re.compile(r"[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?")


def scale_path(d, k):
    """Scale SVG path data by k. Arc flags and rotation stay as they are."""
    out, cmd, argi = [], None, 0
    for token in _num.findall(d):
        if token.isalpha():
            cmd, argi = token, 0
            out.append(token)
            continue
        value = float(token)
        if cmd in "aA" and argi % 7 in (2, 3, 4):
            out.append(token)
        else:
            out.append(f"{value * k:.3f}")
        argi += 1
    return " ".join(out)


def stroke_paths(parent, name, paths, size, view, color, weight):
    box = F(parent, name, w=size, h=size)
    k = size / view
    for d in paths:
        S("node.create", {"type": "vector", "parent": box, "x": 0, "y": 0, "path": scale_path(d, k),
                          "select": False,
                          "props": {"fill": None, "stroke": col(color), "strokeWeight": round(weight * k, 2),
                                    "strokeCap": "round", "strokeJoin": "round"}}, ref=False)
    return box


def logo(parent, width):
    """The wordmark at the given width, with its height taken from the SVG's viewBox."""
    root = ET.parse(LOGO_FILE).getroot()
    _, _, view_w, view_h = (float(v) for v in root.get("viewBox").split())
    k = width / view_w
    box = F(parent, "logo", w=round(width, 2), h=round(view_h * k, 2))
    for el in root.iter(f"{SVG_NS}path"):
        path = scale_path(el.get("d"), k)
        fill_token = LOGO_FILLS.get(el.get("fill", "").upper())
        stroke_token = LOGO_FILLS.get(el.get("stroke", "").upper())
        if fill_token:
            props = {"fill": col(fill_token)}
        elif stroke_token:
            # Stroke-only paths, such as the reflection in the a, keep their weight and caps.
            props = {
                "fill": None,
                "stroke": col(stroke_token),
                "strokeWeight": round(float(el.get("stroke-width", "1")) * k, 2),
                "strokeCap": "round" if el.get("stroke-linecap") == "round" else "butt",
            }
        else:
            continue
        S("node.create", {"type": "vector", "parent": box, "x": 0, "y": 0, "path": path,
                          "select": False, "props": props}, ref=False)
    return box


def icon(parent, key, size, color):
    return stroke_paths(parent, f"icon/{key}", ICONS[key], size, 24, color, 2)




# ---------------------------------------------------------------- building blocks
# Spacing (Focused): 4 / 8 / 12 / 16 / 24 / 32. Radii: 8 controls, 12 cards. Control height 36
# (40 for form inputs). Text: 12 caption, 13 label, 14 body, 16 section title, 24 page title.
CUSTOMERS = [
    ("Mara Lopez", "mara@example.com", "Active", "2 Nov 2026"),
    ("Tom Reilly", "tom@example.com", "Active", "28 Oct 2026"),
    ("Priya Shah", "priya@example.com", "Paused", "14 Oct 2026"),
    ("Jonas Berg", "jonas@example.com", "Active", "9 Oct 2026"),
    ("Aisha Khan", "aisha@example.com", "Paused", "2 Oct 2026"),
]
NAV = [("Workspace", ["Dashboard", "Customers", "Products", "Orders"]), ("Admin", ["Settings"])]


def sidebar(parent):
    side = F(parent, "Menu", layout="vertical", w=224, fill="surface", stroke="border", strokeWeight=1,
             padding=[20, 12, 20, 12], gap=2, sV="fill")
    brand = F(side, "Brand", layout="horizontal", padding=[0, 8, 16, 8], sH="fill")
    logo(brand, 124)
    for group, items in NAV:
        label = F(side, f"group/{group}", layout="horizontal", padding=[12, 8, 4, 8], sH="fill")
        T(label, group.upper(), 11, "semibold", "muted")
        for item in items:
            active = item == "Customers"
            row = F(side, f"menu/{item}", layout="horizontal", h=36, padding=[0, 10, 0, 10], cornerRadius=8,
                    fill="accentSoft" if active else None, crossAlign="center", sH="fill")
            T(row, item, 14, "semibold" if active else "regular", "accent" if active else "text")


def topbar(parent, compact=False, back=False):
    """Desktop: organization name and user. Phone: a menu button (or back on a form) beside the logo."""
    pad = 16 if compact else 28
    bar = F(parent, "Topbar", layout="horizontal", h=56, fill="surface", stroke="border", strokeWeight=1,
            padding=[0, pad, 0, pad], mainAlign="spaceBetween", crossAlign="center", sH="fill")
    left = F(bar, "Navigation", layout="horizontal", gap=12, crossAlign="center")
    if compact:
        icon(left, "chevronLeft" if back else "menu", 24, "text")
        logo(left, 96)
    else:
        T(left, "Acme Co", 14, "semibold", "textStrong")
    user = F(bar, "User", layout="horizontal", gap=10, crossAlign="center")
    if not compact:
        T(user, "Admin", 14, "regular", "muted")
    F(user, "avatar", w=28, h=28, fill="accent", cornerRadius=14)


def page_button(parent, label, active=False, disabled=False):
    color = "accentText" if active else "muted" if disabled else "text"
    b = F(parent, f"page/{label}", layout="horizontal", h=32, padding=[0, 12, 0, 12], cornerRadius=8,
          fill="accentStrong" if active else "surface", stroke="border", strokeWeight=1, crossAlign="center")
    T(b, label, 13, "semibold", color)


def pager(parent, compact=False):
    bar = F(parent, "Pagination", layout="horizontal", gap=8, crossAlign="center", mainAlign="spaceBetween",
            sH="fill")
    T(bar, "Page 1 of 9" if compact else "Showing 1–5 of 42 customers", 13, "regular", "muted")
    controls = F(bar, "Controls", layout="horizontal", gap=6, crossAlign="center")
    page_button(controls, "Previous", disabled=True)
    if not compact:
        for number in ("1", "2", "3"):
            page_button(controls, number, active=number == "1")
        T(controls, "…", 13, "regular", "muted")
        page_button(controls, "9")
    page_button(controls, "Next")


def content(parent, name, padding=28):
    return F(parent, name, layout="vertical", gap=20, padding=padding, sH="fill", sV="fill")


def page_title(parent, title, subtitle, compact=False, action=None):
    head = F(parent, "Heading", layout="horizontal", mainAlign="spaceBetween", crossAlign="center", sH="fill")
    text = F(head, "Title", layout="vertical", gap=2)
    T(text, title, 22 if compact else 24, "bold", "textStrong")
    T(text, subtitle, 14, "regular", "muted")
    if action:
        button(head, action)


def search_box(parent, w=None, placeholder="Search customers"):
    box = F(parent, "Search", layout="horizontal", w=w, h=36, fill="surface", stroke="border", strokeWeight=1,
            cornerRadius=8, padding=[0, 10, 0, 10], gap=8, crossAlign="center", sH="fixed" if w else "fill")
    icon(box, "search", 16, "muted")
    T(box, placeholder, 14, "regular", "muted")


def chip(parent, label, active=False):
    c = F(parent, f"filter/{label}", layout="horizontal", h=32, padding=[0, 12, 0, 12], cornerRadius=999,
          fill="accentSoft" if active else "surface", stroke="accent" if active else "border", strokeWeight=1,
          crossAlign="center", gap=6)
    T(c, label, 13, "semibold" if active else "regular", "accent" if active else "text")
    if not active:
        icon(c, "chevronDown", 14, "muted")


def filters(parent, compact=False):
    if compact:
        # Phone: search takes the full width, the filter chips sit on a second row inside the 16px gutters.
        bar = F(parent, "Filters", layout="vertical", gap=8, sH="fill")
        search_box(bar)
        chips = F(bar, "Filter chips", layout="horizontal", gap=8, crossAlign="center", sH="fill")
        chip(chips, "Status: Active", active=True)
        chip(chips, "Plan")
        chip(chips, "Updated")
        return
    bar = F(parent, "Filters", layout="horizontal", gap=8, crossAlign="center", sH="fill")
    search_box(bar, w=320)
    chip(bar, "Status: Active", active=True)
    chip(bar, "Plan")
    chip(bar, "Updated")


def customer_table(parent, compact=False):
    table = F(parent, "Table", layout="vertical", fill="surface", stroke="border", strokeWeight=1,
              cornerRadius=12, sH="fill", clip=True)
    if not compact:
        header = F(table, "Header", layout="horizontal", padding=[10, 16, 10, 16], gap=16, fill="bg", sH="fill")
        for label in ("Name", "Email", "Status", "Updated"):
            T(header, label, 12, "semibold", "muted", fill_width=True)
    for name, email, status, updated in CUSTOMERS:
        row = F(table, f"row/{name}", layout="horizontal", padding=[11, 16, 11, 16], gap=16,
                crossAlign="center", sH="fill", stroke="border", strokeWeight=1)
        if compact:
            text = F(row, "Record", layout="vertical", gap=1, sH="fill")
            T(text, name, 14, "semibold", "textStrong")
            T(text, email, 13, "regular", "muted")
            status_pill(row, status, status == "Active")
        else:
            T(row, name, 14, "semibold", "textStrong", fill_width=True)
            T(row, email, 14, "regular", "text", fill_width=True)
            cell = F(row, "cell/status", layout="horizontal", crossAlign="center", sH="fill")
            status_pill(cell, status, status == "Active")
            T(row, updated, 14, "regular", "muted", fill_width=True)


def tile(parent, label, value, delta, good=True):
    t = F(parent, f"tile/{label}", layout="vertical", gap=6, padding=16, fill="surface", stroke="border",
          strokeWeight=1, cornerRadius=12, sH="fill")
    T(t, label, 13, "regular", "muted")
    T(t, value, 26, "bold", "textStrong")
    T(t, delta, 13, "semibold", "success" if good else "danger")


def tiles(parent, compact=False):
    data = [("Customers", "1,284", "+36 this month", True), ("Active plans", "912", "+2.1%", True),
            ("Open orders", "58", "+9 since Monday", False), ("Revenue", "$48.2k", "+4.8%", True)]
    if compact:
        for i in range(0, 4, 2):
            row = F(parent, f"Tiles/{i // 2 + 1}", layout="horizontal", gap=12, sH="fill")
            for item in data[i:i + 2]:
                tile(row, *item)
    else:
        row = F(parent, "Tiles", layout="horizontal", gap=16, sH="fill")
        for item in data:
            tile(row, *item)


def list_screen(parent, compact=False):
    c = content(parent, "Customers", padding=16 if compact else 28)
    page_title(c, "Customers", "42 records", compact=compact, action=None if compact else "New customer")
    filters(c, compact=compact)
    customer_table(c, compact=compact)
    pager(c, compact=compact)


def dashboard_screen(parent, compact=False):
    c = content(parent, "Dashboard", padding=16 if compact else 28)
    page_title(c, "Dashboard", "Last 30 days", compact=compact)
    tiles(c, compact=compact)
    section = F(c, "Recent customers", layout="vertical", gap=12, sH="fill")
    T(section, "Recent customers", 16, "semibold", "textStrong")
    customer_table(section, compact=True)


def checkbox(parent, label, checked):
    row = F(parent, f"checkbox/{label}", layout="horizontal", gap=10, crossAlign="center", sH="fill")
    box = F(row, "box", layout="horizontal", w=20, h=20, cornerRadius=5,
            fill="accentStrong" if checked else "surface", stroke="accentStrong" if checked else "border",
            strokeWeight=1, mainAlign="center", crossAlign="center")
    if checked:
        icon(box, "check", 14, "accentText")
    T(row, label, 14, "regular", "text")


def toggle(parent, label, on):
    row = F(parent, f"toggle/{label}", layout="horizontal", gap=10, crossAlign="center", sH="fill",
            mainAlign="spaceBetween")
    T(row, label, 14, "regular", "text")
    track = F(row, "track", layout="horizontal", w=40, h=24, cornerRadius=12, padding=2,
              fill="accentStrong" if on else "border", mainAlign="max" if on else "min", crossAlign="center")
    F(track, "thumb", w=20, h=20, cornerRadius=10, fill="surface")


def field(parent, label, value=None, hint=None, error=None, select=False, placeholder=None, tall=False):
    group = F(parent, f"field/{label}", layout="vertical", gap=6, sH="fill")
    T(group, label, 13, "semibold", "text")
    box = F(group, "input", layout="horizontal", h=72 if tall else 40, padding=[0, 12, 0, 12], fill="surface",
            stroke="danger" if error else "border", strokeWeight=1, cornerRadius=8, mainAlign="spaceBetween",
            crossAlign="min" if tall else "center", sH="fill")
    if tall:
        pad = F(box, "pad", layout="vertical", padding=[10, 0, 0, 0], sH="fill")
        T(pad, value, 14, "regular", "textStrong", fill_width=True)
    else:
        T(box, value or placeholder, 14, "regular", "textStrong" if value else "muted")
    if select:
        icon(box, "chevronDown", 16, "muted")
    if error:
        T(group, error, 13, "regular", "danger", fill_width=True)
    elif hint:
        T(group, hint, 13, "regular", "muted", fill_width=True)


def form_section(parent, title, description, compact=False):
    card = F(parent, f"section/{title}", layout="vertical", gap=16, padding=16 if compact else 20, fill="surface",
             stroke="border", strokeWeight=1, cornerRadius=12, sH="fill")
    head = F(card, "Section header", layout="vertical", gap=2, sH="fill")
    T(head, title, 16, "semibold", "textStrong")
    T(head, description, 13, "regular", "muted", fill_width=True)
    return card


def two_up(parent, compact):
    if compact:
        return parent
    return F(parent, "Row", layout="horizontal", gap=16, sH="fill")


def edit_screen(parent, compact=False, rejected=False):
    c = content(parent, "Edit customer", padding=16 if compact else 28)
    page_title(c, "Edit customer", "Mara Lopez", compact=compact)
    form = F(c, "Form", layout="vertical", gap=16, w=None if compact else 760, sH="fill" if compact else "fixed")
    clash = "Email is already used by another customer."
    if rejected:
        banner = F(form, "Rejected save", layout="horizontal", gap=10, padding=14, fill="dangerSoft",
                   stroke="danger", strokeWeight=1, cornerRadius=8, sH="fill")
        icon(banner, "alert", 18, "danger")
        text = F(banner, "Message", layout="vertical", gap=2, sH="fill")
        T(text, "Changes were not saved", 14, "semibold", "danger")
        T(text, clash, 13, "regular", "text", fill_width=True)
    profile = form_section(form, "Profile", "Who the customer is.", compact)
    row = two_up(profile, compact)
    field(row, "Name", "Mara Lopez")
    field(row, "Email", "mara@example.com", error=clash if rejected else None)
    field(profile, "Notes", "Prefers email contact.", hint="Visible to admins only.", tall=True)
    plan = form_section(form, "Plan", "Billing and access.", compact)
    row = two_up(plan, compact)
    field(row, "Plan", "Pro", select=True)
    field(row, "Region", placeholder="Choose a region", select=True)
    checkbox(plan, "Send invoices by email", True)
    toggle(plan, "Account active", True)
    actions = F(form, "Actions", layout="horizontal", gap=8, crossAlign="center")
    button(actions, "Save changes")
    button(actions, "Cancel", primary=False)


def state_label(parent, text):
    T(parent, text.upper(), 11, "semibold", "muted")


def states_screen(parent, compact=False):
    c = content(parent, "States", padding=16 if compact else 28)
    page_title(c, "States", "Shown in place of the record list", compact=compact)
    state_label(c, "Empty")
    empty = F(c, "Empty state", layout="vertical", gap=8, padding=28, fill="surface", stroke="border",
              strokeWeight=1, cornerRadius=12, crossAlign="center", sH="fill")
    T(empty, "No customers yet", 18, "bold", "textStrong")
    T(empty, "Add your first customer to get started.", 14, "regular", "muted")
    button(empty, "New customer")
    state_label(c, "Loading")
    skeleton = F(c, "Loading state", layout="vertical", gap=12, padding=20, fill="surface", stroke="border",
                 strokeWeight=1, cornerRadius=12, sH="fill")
    for i in range(3):
        rect(skeleton, f"skeleton/{i + 1}", 14, "border", radius=7)
    state_label(c, "Error")
    banner = F(c, "Error state", layout="horizontal", gap=10, padding=14, fill="dangerSoft", stroke="danger",
               strokeWeight=1, cornerRadius=8, crossAlign="center", sH="fill")
    icon(banner, "alert", 18, "danger")
    T(banner, "Could not load customers.", 14, "semibold", "danger", fill_width=True)
    button(banner, "Try again", primary=False)
    state_label(c, "Saved")
    saved = F(c, "Saved state", layout="horizontal", gap=10, padding=14, fill="successSoft", stroke="success",
              strokeWeight=1, cornerRadius=8, crossAlign="center", sH="fill")
    icon(saved, "check", 18, "success")
    T(saved, "Customer saved.", 14, "semibold", "success")


def desktop_page():
    screens = [("Customers", list_screen), ("Edit customer", edit_screen), ("States", states_screen),
               ("Dashboard", dashboard_screen),
               ("Rejected save", lambda p: edit_screen(p, rejected=True))]
    for row, (label, build) in enumerate(screens):
        for mode, x in (("Light", 0), ("Dark", 1520)):
            frame = screen(f"Desktop / {mode} / {label}", x, row * 960, 1440, 900, mode)
            sidebar(frame)
            main = F(frame, "Main", layout="vertical", sH="fill", sV="fill", fill="bg")
            topbar(main)
            build(main)


def mobile_page():
    screens = [("Customers", list_screen), ("Edit customer", edit_screen), ("Dashboard", dashboard_screen),
               ("States", states_screen),
               ("Rejected save", lambda p, compact: edit_screen(p, compact, True))]
    for row, (label, build) in enumerate(screens):
        for mode, x in (("Light", 0), ("Dark", 430)):
            frame = screen(f"Mobile / {mode} / {label}", x, row * 900, 390, 844, mode)
            page = F(frame, "Screen", layout="vertical", sH="fill", sV="fill", fill="bg")
            topbar(page, compact=True, back=label in ("Edit customer", "Rejected save"))
            build(page, compact=True)


def main():
    setup_variables()
    S("page.rename", {"name": "Desktop"}, ref=False)
    desktop_page()
    mobile = S("page.add", {"name": "Mobile"})
    S("page.select", {"id": mobile}, ref=False)
    mobile_page()
    S("page.select", {"index": 0}, ref=False)
    for step in steps:
        print(json.dumps(step, ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())
