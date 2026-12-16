/* Hypixel API key modal */

function getApiKey() {
    return (localStorage.getItem(STORAGE_KEYS.apiKey) || '').trim();
}

function openApiKeyModal(errorMsg = '') {
    const modal = document.getElementById('api-key-modal');
    const input = document.getElementById('api-key-input');
    const errEl = document.getElementById('modal-err');
    input.value = getApiKey();
    if (errorMsg) {
        errEl.textContent = errorMsg;
        errEl.style.display = 'block';
    } else {
        errEl.style.display = 'none';
    }
    modal.style.display = 'flex';
    setTimeout(() => input.focus(), 50);
}

function closeApiKeyModal() {
    document.getElementById('api-key-modal').style.display = 'none';
}

function saveApiKey() {
    const input = document.getElementById('api-key-input');
    const key = (input.value || '').trim();
    const errEl = document.getElementById('modal-err');

    if (!key) {
        errEl.textContent = '[!] Please enter a valid Hypixel API key.';
        errEl.style.display = 'block';
        return;
    }

    localStorage.setItem(STORAGE_KEYS.apiKey, key);
    closeApiKeyModal();
    // Carry on with the lookup that asked for the key
    if (document.getElementById('craft-username').value.trim()) {
        loadPlayerProfiles();
    }
}
