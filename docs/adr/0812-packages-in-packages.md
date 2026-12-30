# ADR 0812: Packages in packages in class diagrams

- Status: Accepted
- Date: 2026-12-29
- Issues: #812, #579
- Amends: [ADR 0002](0002-uml-document-format.md), under the rule of [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

The packages of a class diagram stood side by side, while real packages lie in others. State, component, use case and deployment diagrams already have elements that lie in others.

## Decision

A package has an optional field `parent` with the `id` of the package it lies in. Version 1 stays: a file without the field means what it meant.

- The list of packages stays flat, over any number of levels, and a class names only the package it lies in directly.
- The rules are those of the other nested kinds: a file with an unknown parent or a circle can be read, and lint reports the errors `unknown-parent` and `parent-cycle`.
- A package that holds only packages is not empty.
- An edit makes no unknown parent and no circle. What lies in a deleted package goes to the package around it, or to none. That differs from states, which are deleted with what lies in them, but a deleted package has always left its classes in the diagram.
- A package keeps its own `position` and `size`, also when others lie in it, because it has them today. A position stays one of the whole diagram.

## Consequences

- Existing files do not change, also when they are saved again.
- An earlier release refuses a file with `parent` on a package and names the field.
- Exports that cannot show an unknown parent or a circle write the package at the top, with a comment.

## Alternatives

- **Packages inside the list of their package.** The file shows the nesting, but putting a package into another moves a block of lines, and every path depends on the depth.
- **A name with dots**, such as `domain.orders`. No new field, but renaming a package would change the names of all in it, and a dot in a name would get a meaning.
