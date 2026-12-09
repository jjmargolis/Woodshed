// Demo build: install the in-browser adapter, then start the app. The app is imported
// dynamically because the core reads window.woodshed as its modules load.
import './adapter.js';

await import('../main.js');
