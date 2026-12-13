# Latte cPanel design brief

Tracks erme2/Latte#59. The Figcraft designs for the admin console go in this folder. This brief sets what they must cover, so the designs and the frontend can be checked against it.

## Scope

- A basic cPanel-style shell: sidebar navigation, top bar and content area.
- Theme support from the start. Colours and type come from tokens, not from screen-specific values.
- Phone width works. The layout keeps a 16px side gutter and never scrolls horizontally.

## Screens

1. **Shell**: sidebar (collapsible), top bar with organization and account, content area.
2. **List / table**: header with actions, filter row, rows, pagination.
3. **Detail / edit form**: fields grouped in sections, save and cancel, inline validation.
4. **States**: empty, loading and error, shown on the list screen.

## Theme tokens

Every theme defines the same token names. The frontend exposes them as CSS custom properties on `:root`, with the dark values also set under `[data-theme="dark"]`.

| Token | Used for |
| --- | --- |
| `--color-bg` | Page background |
| `--color-surface` | Sidebar, cards, table rows |
| `--color-text` | Primary text |
| `--color-text-muted` | Secondary text, labels, placeholders |
| `--color-border` | Dividers, input borders |
| `--color-accent` | Primary buttons, active navigation |
| `--color-danger` | Destructive actions, validation errors |
| `--color-success` | Saved and confirmed states |
| `--font-body`, `--font-heading` | Typography families |
| `--space-1` … `--space-6` | Spacing scale |
| `--radius-sm`, `--radius-md` | Corner radii |

Themes to design: **light** (default) and **dark**. Every colour pair must reach WCAG AA contrast for text.

## Design file

The design source is **`latte-cpanel.figcraft`**, made with [FigCraft](https://github.com/storytold/figcraft) (0.15 or newer). It's a local file kept in git, so design changes are versioned with the code.

| Page | Contents |
| --- | --- |
| **Desktop** (1440×900) | Dashboard, customers list, edit form, states (empty, loading, error) and rejected save, each in light (left) and dark (right) |
| **Mobile** (390×844) | Dashboard, customers list, edit form, states and rejected save, light and dark |

## Design system (v2, Focused direction)

Latte screens are generated from Pane maps (erme2/Latte#101), so these screens are worked examples of the building blocks a generated screen is made of. The customers list and edit form stand in for any record list and form. The renderer follows these blocks and the theme tokens above.

| Building block | Where it is shown | Tokens |
| --- | --- | --- |
| Shell and menu (sidebar with grouped items, top bar, phone top bar with menu or back button) | every screen | `--color-surface`, `--color-border`, `--color-accent`, `--color-text-muted` |
| Record list / table (header, rows, status pills, pagination) | Customers | `--color-surface`, `--color-border`, `--color-success`, `--space-*`, `--radius-md` |
| Filters (search field, filter chips, dropdowns) | Customers | `--color-border`, `--color-accent`, `--radius-sm` |
| Record form in sections, with field widgets (text, textarea, select, checkbox, toggle) and helper text | Edit customer | `--color-text`, `--color-text-muted`, `--color-border`, `--color-accent`, `--radius-sm` |
| Dashboard tiles and a short recent-records list | Dashboard | `--color-surface`, `--color-text`, `--color-success`, `--color-danger` |
| Empty, loading and error states | States | `--color-text-muted`, `--color-danger` |
| Rejected save (banner plus inline field error) | Rejected save | `--color-danger` |

Phone screens keep a 16px gutter and never scroll horizontally.

The logo is the Latte wordmark (erme2/Latte#63). `design/logo/latte-logo.svg` is the light version, copied from `design/logo/wordmark/`, and the shell uses it: the sidebar on desktop, and the top bar on phone. The letters use the navy text colour, and the cut-outs use the surface colour. The list has pagination controls, and the phone screens have a menu button (list) or back button (edit form).

Colours are variables in the **Theme** collection with two modes, **Light** and **Dark**. To check a screen in the other theme, select it and switch its Theme mode. The font is Inter, Latte's stack in `src/index.css`.

Regenerate the file with the build script (it overwrites `latte-cpanel.figcraft`, so make manual edits in FigCraft only after you stop regenerating):

```bash
python3 design/build/build_design.py > latte.jsonl
figcraft-cli run latte.jsonl --out design/latte-cpanel.figcraft
figcraft-cli export design/latte-cpanel.figcraft -o design/previews/ --page Desktop
figcraft-cli export design/latte-cpanel.figcraft -o design/previews/ --page Mobile
```

## Deliverables

- [x] Design file `design/latte-cpanel.figcraft`: shell, list, form and states in light and dark, plus phone width
- [x] Token values for both themes, matching the table above
- [x] PNG previews in `design/previews/` (Desktop and Mobile, exported with figcraft-cli 0.18.0), regenerated for the v2 design system
- [ ] Review and approval of the designs before frontend work starts

## Out of scope

- The Latte product screens and their data, which come from the product extension.
- Code. The frontend follows these designs in a later ticket.

## Records design (tables index, record list, record form)

Tracks erme2/Latte#109. **`latte-records.figcraft`** is the map-driven record screens, in the same v2 design system and Theme variables. Every part is generated from the Pane maps: the menu from the maps menu, the tables index from the table maps, and each list and form from one table's map and its `ui` part. Customers stands in for any mapped table.

| Page | Contents |
| --- | --- |
| **Desktop** (1440 wide) | All tables (every table map the caller can see, with source, record count and map version), Customers record list (columns, sort, filter dropdowns, search, status pills, avatar, row actions, select boxes, full pagination), Edit customer (a vertical section with fields in a grid and a horizontal label-left section, inline error, read-only field, Save / Cancel / Delete), light and dark |
| **Mobile** (390 wide) | The same three screens, light and dark |
| **Map to UI** | Which map key drives each part, marked **Existing** (in Pane's `docs/map-ui.md` and drawn by Latte today), **Latte** (Pane already serves it, only the renderer changes) or **New key** (Pane's contract and Latte both change) |

Delivery: Pane#269 (new `ui` keys), Latte#110 (All tables), Latte#111 (record list), Latte#112 (record form), Latte#113 (bulk delete), Latte#114 (maps editor). `docs/architecture.md` ("Records design") has the same split.

```bash
python3 design/build/build_records.py > records.jsonl
figcraft-cli run records.jsonl --out design/latte-records.figcraft
figcraft-cli export design/latte-records.figcraft -o design/previews/records/ --page Desktop
figcraft-cli export design/latte-records.figcraft -o design/previews/records/ --page Mobile
figcraft-cli export design/latte-records.figcraft -o design/previews/records/ --page "Map to UI"
```
