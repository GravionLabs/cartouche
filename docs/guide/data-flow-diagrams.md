# Data flow diagrams

The data flow editor shows where data comes from, what works on it, where it rests and which trust boundaries it crosses on the way: the picture that a threat model starts from. Each change is written into one `*.dfd.yaml` file, which you can also edit by hand: see [the format of data flow diagrams](../specs/data-flow-diagram-format.md). The web app, the desktop app and the [VS Code extension](vscode.md) edit these diagrams.

Cartouche finds mistakes of the diagram, such as a flow that no process takes part in. It does not find threats: which dangers a flow or a boundary brings is for you to judge.

## Start a diagram

Choose **New…**, then **Empty** data flow diagram or one of the samples: the data of a checkout, with a trust boundary inside another, and a password reset. **Open…** opens a file, and so does dropping it on the page.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/dfd-boundaries-dark.png">
  <img src="../images/guide/dfd-boundaries-light.png" alt="The data flow of a checkout: a shopper sends an order into a cloud account, whose private network charges the card, keeps the order and calls a payment provider">
</picture>

## A data flow diagram or a C4 diagram?

| Take | When |
| :-- | :-- |
| a **data flow** diagram | you follow data: what is sent, where it rests and where it passes from one level of trust to another, for example to review the security of a feature |
| a **[C4 diagram](c4-diagrams.md)** | you explain what a system consists of: its users, its neighbors and the applications and data stores that have to run |

## Elements

| Element | What it is | Drawn as |
| :-- | :-- | :-- |
| **External entity** | a person or system outside of what you describe, which sends or receives data | a rectangle |
| **Process** | what works on data | a shape with round corners |
| **Data store** | where data rests, such as a database or a file | two lines, above and below its text |
| **Trust boundary** | what lies in it trusts each other more than what lies outside | a dashed frame with its name at the top left |

Add them with the buttons of the toolbar below the canvas. **Rename** with a double click, with `F2` or in the inspector, which also has the type, the description and the color.

## Flows

A **flow** is an arrow from one element to another: the data goes that way, and an answer is a flow of its own. It has a text, which says which data it is, and a protocol, such as `HTTPS`. Draw it by dragging from the dot of an element to another one, or with `C` and the arrow keys, and type its text. The protocol is edited in the inspector. A trust boundary is neither start nor target of a flow.

Data moves only where a process works on it, so one end of a flow should be a process; **Problems** warns about another flow.

## Trust boundaries

Drag an element into a boundary and out of it again, or choose its **Trust boundary** in the inspector. A boundary can lie in another one, such as a private network in a cloud account. A boundary with elements in it takes its place and size from them, and it keeps its type until they are moved out.

### The mark of a crossing

A flow **crosses** each boundary that holds exactly one of its ends, at any depth. Such a flow has a thick line and a filled arrow, every other one a thin line and an open arrow. You do not write this: it follows from where the elements lie, and it changes when you move one. The **Legend** on the canvas and below the exported picture explains both, and the inspector of a flow lists the boundaries it crosses, in the order the data passes them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/guide/dfd-inspector-dark.png">
  <img src="../images/guide/dfd-inspector-light.png" alt="The flow from charging the card to the payment provider selected, with the two trust boundaries it crosses in the inspector">
</picture>

## Add the next element

- The **+** of a selected element, `Shift+N` or a line let go on the empty canvas open a menu of **External entity**, **Process** and **Data store**; the choice is added with its flow. `N` adds a process right away. Type the name of the new element; after `Enter` the field for the text of the flow follows. Nothing follows a trust boundary: with one selected, `N` adds another boundary beside it.
- The **+** of a selected flow inserts an element into it.

## Drawing with the keyboard

A data flow diagram can be drawn with the keyboard alone, and each step is announced to screen readers. The buttons of the bottom toolbar, which `Tab` reaches, add an external entity, process, data store or trust boundary. `Home` and `End` select the first and the last element.

| Key | What it does |
| :-- | :-- |
| `F2` | rename the selected element, or edit the text of the selected flow |
| `N`, `Shift+N` | add the next process, or choose the next element, with its flow |
| `C` | draw a flow from the selected element: the arrows choose the target, `Enter` adds it, `Esc` ends |
| `Enter` | edit the text of the selected flow |
| `Ctrl` with an arrow | follow a flow |
| `Alt` with an arrow | move the selected elements by one grid step |
| `Space`, then arrows, then `Space` | pick an element up, move it and drop it |
| `Ctrl+C`, `Ctrl+X`, `Ctrl+V`, `Ctrl+D` | copy, cut, paste and duplicate the selected elements |
| `Delete` | remove what is selected |

Without the mouse, put an element into a boundary by choosing its **Trust boundary** in the inspector. [Keyboard shortcuts](shortcuts.md) lists all keys.

## Arrange and check

Elements without a position are placed by the automatic layout; the **layout** menu of the toolbar sets the direction and the spacing and has **Lay out anew**. **Problems** lists the mistakes of the diagram, such as a process without an outgoing flow; the rules are in [the format](../specs/data-flow-diagram-format.md#findings). **Source** and **Save** work as for [class diagrams](class-diagrams.md#the-text-saving-and-exporting).

## Export

**Export** makes SVG and PNG pictures with the legend, a Mermaid `flowchart`, PlantUML, a Markdown page and JSON. In the Mermaid and PlantUML texts a flow that crosses a boundary is a thick line.

The Markdown page has no picture. It has a table for each type of element and one of all flows, and then the section **Flows across trust boundaries**, with the boundaries each of these flows crosses: the list to go through in a review. Without such a flow the section says so.

The [command line](command-line.md) does the same:

```sh
cartouche lint checkout.dfd.yaml
cartouche export checkout.dfd.yaml --to md --out checkout.md
```

`cartouche diff` says in words what changed between two versions, also that a flow crosses other boundaries than before: see [Compare](command-line.md#compare).

```sh
cartouche diff old.dfd.yaml checkout.dfd.yaml
```

## Write it by hand

```yaml
kind: data-flow-diagram
version: 1
name: Newsletter
elements:
  - id: reader
    type: external
    name: Reader
  - id: server
    type: boundary
    name: Server
  - id: subscribe
    name: Subscribe
    parent: server
  - id: addresses
    type: store
    name: Addresses
    parent: server
flows:
  - id: address
    from: reader
    to: subscribe
    text: email address
    protocol: HTTPS
  - id: keep
    from: subscribe
    to: addresses
    text: email address
```

Every field is listed in [the format of data flow diagrams](../specs/data-flow-diagram-format.md).
