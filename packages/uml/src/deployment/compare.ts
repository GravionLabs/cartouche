// Two states of a deployment diagram in one drawing: see `../nested/compare`.

import { changeSummary } from '@gravionlabs/cartouche-drawing';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { together } from '../nested/compare';
import { DEPLOYMENT_PARTS, diffDeploymentDiagrams } from './diff';
import { DEPLOYMENT_PADDING, layoutDeploymentDiagram } from './layout';
import type { DeploymentDiagram } from './model';
import { deploymentSize } from './size';
import { drawDeploymentDiagram, renderDeploymentDiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of deployment diagrams. */
export function renderDeploymentDiagramDiffSvg(
  from: DeploymentDiagram,
  to: DeploymentDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffDeploymentDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderDeploymentDiagramSvg(to, options);
  }
  const { elements, links, marks } = together(
    DEPLOYMENT_PARTS,
    {
      layout: layoutDeploymentDiagram,
      withParts: (diagram, elements, relations) => ({ ...diagram, elements, relations }),
      padding: DEPLOYMENT_PADDING,
      headingOf: (element) => deploymentSize(element, true).height,
      holds: ({ type }) => type === 'node',
    },
    from,
    to,
    diff.changes,
  );
  return drawDeploymentDiagram({ ...to, elements, relations: links }, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
  });
}
