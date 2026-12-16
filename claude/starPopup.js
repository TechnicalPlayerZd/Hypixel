/* Star popup */

function triggerStarPopupIfNeeded() {
    if (localStorage.getItem(STORAGE_KEYS.starPopupDismissed) === 'true') return;
    const popup = document.getElementById('star-popup');
    if (popup) {
        setTimeout(() => {
            popup.style.display = 'block';
        }, 600);
    }
}

function closeStarPopup() {
    const popup = document.getElementById('star-popup');
    if (popup) popup.style.display = 'none';
    localStorage.setItem(STORAGE_KEYS.starPopupDismissed, 'true');
}
