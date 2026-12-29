const install = document.querySelector('#install');
let invitation;
window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    invitation = event;
    install.hidden = false;
});
install.onclick = async () => {
    const event = invitation;
    invitation = null;
    install.hidden = true;
    await event?.prompt();
};
window.addEventListener('appinstalled', () => {
    invitation = null;
    install.hidden = true;
});
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./worker.js').catch(error => console.warn('Offline setup failed', error));
}
