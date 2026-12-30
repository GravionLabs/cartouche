# Lint rules

Every rule that `cartouche lint` and the **Problems** list of the editor report (two, on [the file of a reference](#sequence-diagrams), only `cartouche lint` and Problems in VS Code), with its code and its severity: `error` is a mistake that must be fixed, `warning` is probably a mistake, and `info` is a hint. [The command line](command-line.md#check) says what each severity does to the exit code. A file that cannot be read as a diagram has one finding with the code `format`, an error. The formats of each kind describe the rules in more detail: [class diagrams](../specs/class-diagram-format.md#validation), [sequence diagrams](../specs/sequence-diagram-format.md#validation), [state diagrams](../specs/state-diagram-format.md#validation), [activity diagrams](../specs/activity-diagram-format.md#findings), [component diagrams](../specs/component-diagram-format.md#findings), [use case diagrams](../specs/use-case-diagram-format.md#findings), [deployment diagrams](../specs/deployment-diagram-format.md#findings), [entity-relationship diagrams](../specs/er-diagram-format.md#validation), [C4 diagrams](../specs/c4-diagram-format.md#findings), [data flow diagrams](../specs/data-flow-diagram-format.md#findings), [mind maps](../specs/mindmap-format.md#validation) and [flowcharts](../specs/flowchart-format.md#findings).

## Notes and frames

The list `annotations` has the same rules in every kind of diagram: [class diagrams](../specs/class-diagram-format.md#notes-and-frames), [sequence diagrams](../specs/sequence-diagram-format.md#notes-and-frames), [state diagrams](../specs/state-diagram-format.md#notes-and-frames), [activity diagrams](../specs/activity-diagram-format.md#notes-and-frames), [component diagrams](../specs/component-diagram-format.md#notes-and-frames), [use case diagrams](../specs/use-case-diagram-format.md#notes-and-frames), [deployment diagrams](../specs/deployment-diagram-format.md#notes-and-frames), [entity-relationship diagrams](../specs/er-diagram-format.md#notes-and-frames), [C4 diagrams](../specs/c4-diagram-format.md#notes-and-frames), [data flow diagrams](../specs/data-flow-diagram-format.md#notes-and-frames), [mind maps](../specs/mindmap-format.md#notes-and-frames) and [flowcharts](../specs/flowchart-format.md#notes-and-frames).

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-note-target` | error | A note leads to an element that the diagram does not have. |
| `unknown-frame-element` | error | A frame is around an element that the diagram does not have. |
| `repeated-frame-element` | warning | A frame names the same element more than once. |

## Class diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-class` | error | A relation names a class in `from` or `to` that the diagram does not have. |
| `unknown-package` | error | A class lies in a package that the diagram does not have. |
| `unknown-parent` | error | A package lies in a package that the diagram does not have. |
| `parent-cycle` | error | Packages lie in each other in a circle. |
| `inheritance-cycle` | error | Classes inherit from each other in a circle. |
| `duplicate-class-name` | warning | A package has more than one class with the same name. |
| `realization-of-non-interface` | warning | A realization points to a class that does not have the stereotype `interface`. |
| `empty-package` | info | A package has no classes and holds no packages. |
| `duplicate-value` | warning | A class lists the same value more than once. |
| `values-without-enumeration` | warning | A class has values but not the stereotype `enumeration` or `enum`. |
| `navigable-without-association` | warning | A relation that is not an association is marked `navigable`. |
| `duplicate-relation` | warning | A relation has the same kind, ends and label as another one. |

## Sequence diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-participant` | error | A group, message, reference or note names a participant that the diagram does not have. |
| `repeated-participant` | warning | A group or a note names the same participant more than once. |
| `participant-in-two-groups` | error | A participant is in two groups. |
| `group-apart` | error | The participants of a group do not stand beside each other. |
| `empty-group` | warning | A group has no participants. |
| `destroyed-participant` | error | A message goes to a participant after it was destroyed. |
| `created-participant-exists` | error | A `create` message creates a participant that has already taken part. |
| `unknown-message` | error | A note follows a message that the diagram does not have. |
| `reply-without-call` | warning | A reply has no earlier `sync` message from its receiver to its sender. |
| `empty-fragment` | info | A fragment has no messages. |
| `file-not-relative` | warning | A reference names a file that is not a relative path. |
| `file-not-found` | warning | A reference names a file that does not exist. Only in `cartouche lint` and VS Code. |
| `file-not-a-sequence-diagram` | warning | A reference names a file that is no sequence diagram. Only in `cartouche lint` and VS Code. |

The last two need the files beside the diagram, so of the **Problems** lists only that of VS Code has them. They are left out for standard input and a diagram that was never saved, and for a file that may not be read.

## State diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-state` | error | A transition names a state that the diagram does not have. |
| `unknown-parent` | error | A state lies in a state that the diagram does not have. |
| `parent-cycle` | error | States lie in each other in a circle. |
| `pseudostate-parent` | error | A state lies in a pseudostate, such as an initial state, a choice or a history. |
| `transition-into-initial` | error | A transition leads into an initial state. |
| `transition-out-of-final` | error | A transition leaves a final state. |
| `duplicate-initial-state` | error | A state, or the diagram, has a second initial state with the same parent. |
| `unreachable-state` | warning | No transition reaches a state. |
| `missing-initial-state` | warning | A state with states inside it, or the diagram with states, has no initial state. |
| `duplicate-state-name` | warning | Two states with the same parent have the same name. |
| `duplicate-transition` | warning | Two transitions have the same trigger and guard from the same state. |
| `unguarded-choice` | warning | A transition leaves a choice with several ways out and has no guard. |
| `incomplete-choice` | warning | A choice has no way in or no way out. |
| `unbalanced-fork` | warning | A fork has more than one way in or fewer than two ways out. |
| `unbalanced-join` | warning | A join has fewer than two ways in or more than one way out. |
| `history-outside-state` | error | A history does not lie in a state. |
| `duplicate-history` | error | A state has a second history. |
| `history-ways-out` | warning | A history has more than one way out. |

## Activity diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-node` | error | A flow names a node that the diagram does not have. |
| `flow-into-initial` | error | A flow leads into an initial node. |
| `flow-out-of-final` | error | A flow leaves a final node. |
| `unreachable-node` | warning | No path of flows from an initial node reaches a node. |
| `missing-initial-node` | warning | The diagram has nodes but no initial node. |
| `no-outgoing-flow` | warning | No flow leaves an action or a decision. |
| `multiple-outgoing-flows` | warning | More than one flow leaves an action or an initial node. |
| `missing-guard` | warning | More than one flow out of a decision has no guard. |
| `duplicate-guard` | warning | Two flows out of a decision have the same guard. |
| `guard-after-fork` | warning | A flow leaves a fork and has a guard. |
| `needless-node` | warning | A decision or a fork has one flow in and one out. |
| `duplicate-flow` | warning | Two flows have the same nodes and guard. |
| `unknown-lane` | error | A node names a lane that the diagram does not have. |
| `node-outside-lanes` | warning | A node lies in no lane although the diagram has lanes. |

## Component diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-element` | error | A relation names an element that the diagram does not have. |
| `unknown-parent` | error | An element lies in an element that the diagram does not have. |
| `parent-cycle` | error | Elements lie in each other in a circle. |
| `interface-parent` | error | An element lies in an interface. |
| `package-in-component` | error | A package lies in a component. |
| `not-component-to-interface` | error | A `provides` or `requires` relation does not lead from a component to an interface. |
| `depends-on-interface` | error | A `depends-on` relation has an interface at one of its ends. |
| `self-dependency` | error | A `depends-on` relation leads from an element to itself. |
| `unused-interface` | warning | No relation leads to or from an interface. |
| `duplicate-element-name` | warning | Two elements of the same type with the same parent have the same name. |
| `duplicate-relation` | warning | A relation has the same kind and elements as another one. |
| `provided-and-required` | warning | A component both provides and requires the same interface. |

## Use case diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-element` | error | A relation names an element that the diagram does not have. |
| `unknown-parent` | error | An element lies in an element that the diagram does not have. |
| `parent-not-system` | error | An element lies in an element that is no system. |
| `only-use-case-in-system` | error | An element other than a use case lies in a system. |
| `self-relation` | error | A relation connects an element with itself. |
| `system-relation` | error | A relation has a system at one of its ends; a system has no relations. |
| `association-not-actor-and-use-case` | error | An association does not connect an actor and a use case. |
| `not-between-use-cases` | error | An `include` or `extend` relation does not connect two use cases. |
| `generalization-of-different-types` | error | A generalization connects elements of different types. |
| `generalization-cycle` | error | Generalizations run in a circle. |
| `include-cycle` | error | `include` relations run in a circle. |
| `unused-use-case` | warning | No relation leads to or from a use case. |
| `unused-actor` | warning | No relation leads to or from an actor. |
| `duplicate-element-name` | warning | Two elements of the same type with the same parent have the same name. |
| `duplicate-relation` | warning | A relation has the same kind and elements as another one. |

## Deployment diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-element` | error | A relation names an element that the diagram does not have. |
| `unknown-parent` | error | An element lies in an element that the diagram does not have. |
| `parent-cycle` | error | Elements lie in each other in a circle. |
| `artifact-parent` | error | An element lies in a parent that may not hold it. |
| `communication-path-with-artifact` | error | A communication path has an artifact at one of its ends; it connects nodes. |
| `depends-on-node` | error | A `depends-on` relation has a node at one of its ends; it connects artifacts. |
| `self-relation` | error | A relation leads from an element to itself. |
| `duplicate-element-name` | warning | Two elements with the same parent have the same name. |
| `duplicate-relation` | warning | A relation has the same kind and elements as another one. |

## Entity-relationship diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-entity` | error | A relationship names an entity that the diagram does not have. |
| `duplicate-attribute-name` | error | An entity has two attributes with the same name. |
| `entity-without-key` | warning | An entity has no key attribute. |
| `entity-without-relationship` | warning | An entity is in no relationship although the diagram has relationships. |
| `optional-key` | warning | A key attribute is marked optional. |
| `duplicate-entity-name` | warning | Two entities have the same name. |
| `duplicate-relationship` | warning | A relationship has the same ends and label as another one. |

## C4 diagrams

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-element` | error | A relation names an element that the diagram does not have. |
| `boundary-relation` | error | A relation has a boundary at one of its ends. |
| `unknown-parent` | error | An element lies in an element that the diagram does not have. |
| `parent-not-boundary` | error | An element lies in an element that is no boundary. |
| `parent-cycle` | error | Elements lie in each other in a circle. |
| `relation-without-text` | warning | A relation has no text. |
| `element-without-relation` | warning | An element that can have relations has none, although the diagram has relations. |
| `duplicate-element-name` | warning | More than one element has the same name. |
| `empty-boundary` | warning | A boundary holds no element. |

## Data flow diagrams

Both `cartouche lint` and the **Problems** list of the editor report these rules. They find mistakes of the diagram, not threats.

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-element` | error | A flow names an element that the diagram does not have. |
| `boundary-flow` | error | A flow has a trust boundary at one of its ends. |
| `unknown-parent` | error | An element lies in an element that the diagram does not have. |
| `parent-not-boundary` | error | An element lies in an element that is no boundary. |
| `parent-cycle` | error | Boundaries lie in each other in a circle. |
| `flow-without-process` | warning | A flow has no process at either end, such as one between two stores. |
| `duplicate-flow` | warning | Two flows have the same ends and text. |
| `process-without-incoming` | warning | A process has no incoming flow. |
| `process-without-outgoing` | warning | A process has no outgoing flow. |
| `element-without-flow` | warning | A store or an external entity has no flow. |

## Flowcharts

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `unknown-node` | error | A line names a node that the flowchart does not have. |
| `line-into-own-group` | error | A line joins a group with something inside it. |
| `unknown-parent` | error | A node lies in a node that the flowchart does not have. |
| `parent-not-group` | error | A node lies in a node that is no group. |
| `parent-cycle` | error | Nodes lie in each other in a circle. |
| `duplicate-line` | warning | A line is drawn twice, between the same nodes with the same text. |
| `node-without-text` | warning | A node has no text. |
| `empty-group` | warning | A group holds no node. |
| `decision-without-choice` | warning | A decision has fewer than two ways out. |

## Mind maps

| Code | Severity | Rule |
| :-- | :-- | :-- |
| `empty-text` | warning | A node has an empty text. |
| `duplicate-sibling-text` | warning | Two children of a node have the same text. |
