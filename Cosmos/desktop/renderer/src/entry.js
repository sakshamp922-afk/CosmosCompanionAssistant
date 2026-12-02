// One bundle for both pages: the desktop robot overlay and the robot picker.
import { startRobot } from './main.js';
import { startGallery } from './gallery.js';

if (document.body.dataset.page === 'gallery') startGallery();
else startRobot();
