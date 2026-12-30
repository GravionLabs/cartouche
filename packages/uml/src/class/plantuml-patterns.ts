// What the reader of PlantUML class diagrams looks for in a line, and its limits.

/** The keywords that declare a class, with the stereotype a text without one gets. */
export const DECLARATIONS: readonly (readonly [string, string?])[] = [
  ['class'],
  ['abstract'],
  ['interface', 'interface'],
  ['enum', 'enumeration'],
  ['annotation', 'annotation'],
  ['dataclass', 'dataclass'],
  ['exception', 'exception'],
  ['metaclass', 'metaclass'],
  ['protocol', 'protocol'],
  ['record', 'record'],
  ['stereotype', 'stereotype'],
  ['struct', 'struct'],
];

/** Deeper packages would make keys that grow with the square of the input. */
export const MAX_NESTING = 20;
export const MAX_NESTED_NAME = 1000;

// All patterns are sticky and cannot backtrack: each character fits one branch only.
export const NAME = /(?:[\p{L}\p{M}\p{N}_]|\.(?=[\p{L}\p{N}_]))+/uy;
/** A name after `set separator ::`. */
export const COLON_NAME = /(?:[\p{L}\p{M}\p{N}_]|\.(?=[\p{L}\p{N}_])|::(?=[\p{L}\p{N}_]))+/uy;
/** The member a relation or note starts or ends at: `::id`. */
export const MEMBER = /::(?:"[^"]*"|[\p{L}\p{M}\p{N}_]+)/uy;
export const QUOTED = /"([^"]*)"/y;
/** A code stands for a character and ends no stereotype. */
export const STEREOTYPE = /<<((?:<U\+[0-9A-Fa-f]{4,6}>|[^<>])*)>>/y;
/** The spot of a stereotype, `(C,#FF0000)`, which is a style. */
export const SPOT = /^\s*\([^()]*\)/;
/**
 * `#red`, `#back:red;line.dashed`, `##[bold]blue`. As in PlantUML, a `:` is part only after the name
 * of a colored part and with a value right after it; any other `:` starts the text.
 */
export const COLOR =
  /##?(?:\[[a-z]*\])?(?:[\p{L}\p{N}_#;.|/\\-]|(?<=[#;\]](?:text|back|header|line(?:\.(?:dashed|dotted|bold))?|shadowing)):(?=[\p{L}\p{N}_#]))*/iuy;
export const LINK = /\[\[(?:[^\]]|\](?!\]))*\]\]/y;
export const TAG = /\$[\p{L}\p{N}_]+/uy;
export const QUALIFIER = /\[(?!\[)[^[\]]*\]/y;
/** A mark of visibility before the keyword of a class. */
export const CLASS_MARK =
  /[-+#~](?=(?:abstract|annotation|class|enum|interface)(?![\p{L}\p{N}_]))/uy;
export const DIRECTION =
  /(left[ \t]+to[ \t]+right|top[ \t]+to[ \t]+bottom)[ \t]+direction(?![^ \t])/y;
export const NOTE_PLACE = /(?:left|right|top|bottom)(?![\p{L}\p{N}_])/uy;
/** The alignment before `header` or `footer`. */
export const ALIGNMENT = /(?:left|right|center)[ \t]+(?=(?:header|footer)(?![^ \t]))/y;
/** `legend`, with its place after it. */
export const LEGEND = /legend(?:[ \t]+(?:top|bottom|left|right|center))*[ \t]*$/y;
export const CONDITIONAL =
  /!(?:if|ifdef|ifndef|else|elseif|endif|while|endwhile|foreach|endfor|function|endfunction|procedure|endprocedure|unquoted|final|return)(?![\p{L}\p{N}_])/uy;

/**
 * How a statement starts that is not a relation or a member. A line that starts otherwise, as most
 * do, is not tried against each keyword.
 */
export const KEYWORD =
  /(?:[!}<+#~-]|(?:abstract|annotation|bottom|caption|center|class|dataclass|enum|exception|footer|header|hide|interface|left|legend|metaclass|namespace|note|package|protocol|record|remove|restore|right|scale|set|show|skinparam|stereotype|struct|title|together|top|url)(?![\p{L}\p{N}_]))/uy;
