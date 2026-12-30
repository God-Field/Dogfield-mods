// The cards of the old Flash game that look different from today's. All others go by a card of today: see `like` in 3d.json.
// docs/MODS.md of the 3D client explains the format.
import trade from './trade.js';
import blades from './blades.js';
import arms from './arms.js';
import worn from './worn.js';
import mail from './mail.js';
import illusion from './illusion.js';
export default tools => ({ cards: Object.assign({}, ...[trade, blades, arms, worn, mail, illusion].map(f => f(tools))) });
