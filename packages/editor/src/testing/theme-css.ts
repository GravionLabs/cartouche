/** Both sheets of the theme, as a program includes them: for a spec that needs the styles. */
import themes from '../theme/theme.css' with { loader: 'text' };
import highContrast from '../theme/high-contrast.css' with { loader: 'text' };

export default themes + highContrast;
