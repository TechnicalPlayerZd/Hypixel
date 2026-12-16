/* Clipboard */

function copyToClipboard(text, btn, originalText) {
    if (!navigator.clipboard) {
        const el = document.createElement('textarea');
        el.value = String(text);
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
    } else {
        navigator.clipboard.writeText(String(text));
    }
    btn.classList.add('copied');
    btn.textContent = 'Copied!';
    setTimeout(() => {
        btn.classList.remove('copied');
        btn.textContent = originalText;
    }, 1400);
}
