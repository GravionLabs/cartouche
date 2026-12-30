# Class diagrams from code

A class diagram can be drawn from the C# code that already exists, in three places: on the command line, in the web app and in VS Code. The code is only read, as text. It is never run or built, needs no installed compiler, and does not leave your machine. What comes out is an ordinary class diagram file that you can then edit, lint and export like any other.

This page shows the three ways with one small example, says how to keep a large project readable, and lists what is read of C# and what is left out.

## The example

Two files of a shop, in `src/Shop/`:

```csharp
// src/Shop/Order.cs
using Shop.Customers;

namespace Shop.Orders;

public enum OrderState { Open, Paid, Shipped }

public abstract class Document
{
    public string Number { get; set; } = "";
}

public class Order : Document
{
    private readonly List<OrderLine> lines = new();
    public Customer? Buyer { get; set; }
    public OrderState State { get; private set; }

    public void Add(OrderLine line) => lines.Add(line);
    public decimal Total() => 0m;
}

public class OrderLine
{
    public string Sku { get; set; } = "";
    public int Quantity { get; set; }
}
```

```csharp
// src/Shop/Customer.cs
namespace Shop.Customers;

public interface IPayer
{
    void Pay(decimal amount);
}

public class Customer : IPayer
{
    public string Name { get; set; } = "";
    public void Pay(decimal amount) { }
}
```

## Three ways

### On the command line

```sh
cartouche import src/Shop --out docs/shop.uml.yaml --name Shop
```

Without `--out` the YAML goes to standard output. The command prints what it leaves out on standard error, one line each, as `path:line: message`. Its exit code is `0` when the diagram is written, `1` when there is no type or more types than the limit, and `2` for a wrong use. The [command line](command-line.md#import-code) lists every option.

The diagram it writes for the example is:

```yaml
kind: class-diagram
version: 1
name: Shop
packages:
  - id: namespace:Shop.Customers
    name: Shop.Customers
  - id: namespace:Shop.Orders
    name: Shop.Orders
classes:
  - id: Shop.Customers.Customer
    name: Customer
    package: namespace:Shop.Customers
    attributes:
      - visibility: +
        name: Name
        type: string
    methods:
      - visibility: +
        name: Pay
        params: "amount: decimal"
        returns: void
  - id: Shop.Customers.IPayer
    name: IPayer
    package: namespace:Shop.Customers
    stereotype: interface
    methods:
      - visibility: +
        abstract: true
        name: Pay
        params: "amount: decimal"
        returns: void
  - id: Shop.Orders.Document
    name: Document
    package: namespace:Shop.Orders
    abstract: true
    attributes:
      - visibility: +
        name: Number
        type: string
  - id: Shop.Orders.Order
    name: Order
    package: namespace:Shop.Orders
    methods:
      - visibility: +
        name: Add
        params: "line: OrderLine"
        returns: void
      - visibility: +
        name: Total
        returns: decimal
  - id: Shop.Orders.OrderLine
    name: OrderLine
    package: namespace:Shop.Orders
    attributes:
      - visibility: +
        name: Sku
        type: string
      - visibility: +
        name: Quantity
        type: int
  - id: Shop.Orders.OrderState
    name: OrderState
    package: namespace:Shop.Orders
    stereotype: enumeration
    values:
      - Open
      - Paid
      - Shipped
relations:
  - id: Shop.Customers.Customer/realization/Shop.Customers.IPayer
    kind: realization
    from: Shop.Customers.Customer
    to: Shop.Customers.IPayer
  - id: Shop.Orders.Order/association/Shop.Customers.Customer/Buyer
    kind: association
    from: Shop.Orders.Order
    to: Shop.Customers.Customer
    navigable: to
    label: Buyer
    multiplicity:
      to: 0..1
  - id: Shop.Orders.Order/association/Shop.Orders.OrderLine/lines
    kind: association
    from: Shop.Orders.Order
    to: Shop.Orders.OrderLine
    navigable: to
    label: lines
    multiplicity:
      to: 0..*
  - id: Shop.Orders.Order/association/Shop.Orders.OrderState/State
    kind: association
    from: Shop.Orders.Order
    to: Shop.Orders.OrderState
    navigable: to
    label: State
  - id: Shop.Orders.Order/inheritance/Shop.Orders.Document
    kind: inheritance
    from: Shop.Orders.Order
    to: Shop.Orders.Document
```

Then check it, as with any diagram: `cartouche lint docs/shop.uml.yaml`. This example has no finding.

### In the web app

In the web app and the desktop app, choose **Import…** → **C#** (or **Open…**) and pick the `*.cs` files you want together. All that you pick together become one new, unsaved class diagram, named after the first file; the C# files are not changed. A dropped file becomes a diagram of its own, also when several are dropped at once, and dropped files have no relations between them. The notice names what is missing, with file and line, and the first 20 places are listed. The [class diagram guide](class-diagrams.md#from-c) describes the editor side.

### In VS Code

Install the [VS Code extension](install.md#vs-code-extension). Then choose **Cartouche: Class Diagram from Code…** in the context menu of a folder, or of one or more `*.cs` files in the Explorer. From the Command Palette it asks for a folder. The result opens as an untitled diagram, which is not saved until you save it; the warnings go to the **Cartouche** output channel as `path:line: message`. The [VS Code guide](vscode.md#class-diagram-from-code) describes the command.

## Keep a large project readable

A whole project often declares more types than a diagram can show clearly, and a diagram takes at most 200 types. Make it smaller in these ways:

- **Choose folders.** Import one module, such as `src/Shop/Orders`, rather than all of `src`. A folder is read with everything below it, except `bin/`, `obj/`, `node_modules/`, folders with a leading dot, `*.g.cs`, `*.Designer.cs` and symbolic links.
- **`--public-only`** leaves out the types that are not public, with everything inside them, and the members that are not public. Use it to draw the surface of a module.
- **`--without-members`** leaves out attributes and methods but keeps the enumeration values and all relations. Use it for an overview of how the types relate.
- **`--max-types <n>`** raises the limit of 200 types. Only raise it when the diagram stays readable; otherwise choose fewer folders.
- **Leave out `--dependencies`** unless you need it. It adds one dependency for each type that only the methods use, which adds lines quickly.

## What is read

| C# | What becomes of it |
| :-- | :-- |
| `namespace` with types | a package, named with its full name, such as `Shop.Orders`; types outside a namespace are in no package |
| `class`, `interface`, `struct`, `record`, `enum` | a class; an interface gets the stereotype `interface`, an enum the stereotype `enumeration` with its values |
| `abstract class` | an abstract class |
| base class | an inheritance |
| interface of a class, record or struct | a realization |
| interface that extends another interface | an inheritance |
| field or property whose type is in the diagram | an association to that type, navigable to it, labeled with the member's name; it is not an attribute as well |
| collection of such a type (an array, a list, a dictionary's values) | an association with the multiplicity `0..*` |
| nullable such a type | an association with the multiplicity `0..1` |
| field, constant, property, event, positional record parameter | an attribute with its name and type |
| method and constructor | a method with its parameters as `name: Type` and what it returns |
| `public` / `private` / `internal` | `+` / `-` / `~` |
| `protected`, `protected internal`, `private protected` | `#` |
| no modifier | private in a class or struct, public in an interface |
| `static`, `const`, `abstract` | the static or abstract marks of the member |
| method that only uses a type in its parameters or return type, with `--dependencies` | a dependency from the class to that type |
| `partial` parts of one type | one class |

Names are looked up in the enclosing types, the namespace and its parents, then the `using` lines and aliases of the file, and the `global using` lines of all files. Types are written as they are in the code.

## What is left out, and why

Cartouche reads the syntax of the files, not what the compiler would resolve. Each item below is left out or named on standard error, with its file and line where that applies, and the rest is still read.

- **Composition and aggregation.** The code does not say who owns what, so Cartouche never guesses them. Add them by hand, after the import, where you know them.
- **Types outside the given files.** They are not drawn. A member that names one keeps the name as the text of its type.
- **A name that fits several types** gives no relation, and a warning.
- **A base outside the given files**, or a base that would close a circle of base classes, gives no relation, and a warning.
- **Types from other assemblies or from NuGet packages**, and anything that needs the compiler to resolve it, such as the type of a `var`, an inferred generic, or an extension method. Such members are missing or stay as text.
- **Delegates, operators, indexers and finalizers.** The diagram has no place for them; the operators and indexers of a type are counted in one warning.
- **Attributes of the code** such as `[Obsolete]`, **documentation comments** and **default values** are not read.
- **A second type with the same name** that is not a `partial` part of the first gives a warning.
- **A syntax error** gives a warning, and the rest of the file is still read as far as the parser can.
- **A file above 2 MB** is left out with a warning.
- **A walk through folders** stops with a warning after 2,000 files.
- **More than 200 types** give no diagram; choose fewer files, or raise the limit with `--max-types`.

## The code stays on your machine

The files are read as text by a parser that ships with Cartouche, a WebAssembly file. Cartouche does not run, build or compile the code and starts no process. The command reads the files you name; VS Code reads them through its own file access; the web app reads the files you pick in the browser, and the picked code is not sent anywhere. Only the diagram you save is written.

For how coding agents use this, see [coding agents](agents.md).
