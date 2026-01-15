// Global variables
let scanResults = {
    servers: [],
    totalServers: 0,
    totalFiles: 0,
    totalKeys: 0,
    completedServers: 0,
    startTime: null,
    endTime: null
};

let currentScan = null;
let logEntries = [];

// Utility Functions
function logToConsole(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const typeIcon = {
        'info': '>',
        'success': '✓',
        'error': '✗',
        'warning': '!'
    }[type] || '>';
    
    const logEntry = `<div class="log-${type}">${typeIcon} [${timestamp}] ${message}</div>`;
    logEntries.push({message, type, timestamp});
    
    const logConsole = document.getElementById('logConsole');
    if (logConsole) {
        logConsole.innerHTML += logEntry;
        logConsole.scrollTop = logConsole.scrollHeight;
    }
}

function clearLogs() {
    document.getElementById('logConsole').innerHTML = '<div>> Log cleared...</div>';
    logEntries = [];
}

function exportLogs() {
    const logText = logEntries.map(entry => 
        `[${entry.timestamp}] ${entry.message}`
    ).join('\n');
    
    const blob = new Blob([logText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scan-log-${new Date().toISOString().slice(0,10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function updateProgress(progress, status) {
    const progressBar = document.getElementById('scanProgress');
    const statusDiv = document.getElementById('scanStatus');
    
    if (progressBar) {
        progressBar.style.width = `${progress}%`;
        progressBar.textContent = `${Math.round(progress)}%`;
    }
    
    if (statusDiv) {
        statusDiv.textContent = status;
    }
}

function updateStatistics() {
    document.getElementById('totalServers').textContent = scanResults.totalServers;
    document.getElementById('totalFiles').textContent = scanResults.totalFiles;
    document.getElementById('totalKeys').textContent = scanResults.totalKeys;
    document.getElementById('completedServers').textContent = scanResults.completedServers;
}

function showSection(sectionId) {
    document.getElementById('formSection').style.display = 'none';
    document.getElementById('loadingSpinner').style.display = 'none';
    document.getElementById('resultSection').style.display = 'none';
    
    document.getElementById(sectionId).style.display = 'block';
}

function resetScanner() {
    scanResults = {
        servers: [],
        totalServers: 0,
        totalFiles: 0,
        totalKeys: 0,
        completedServers: 0,
        startTime: null,
        endTime: null
    };
    
    document.getElementById('serverResults').innerHTML = '';
    clearLogs();
    showSection('formSection');
}

function toggleTokenVisibility() {
    const pltaInput = document.getElementById('plta');
    const pltcInput = document.getElementById('pltc');
    const isPassword = pltaInput.type === 'password';
    
    pltaInput.type = isPassword ? 'text' : 'password';
    pltcInput.type = isPassword ? 'text' : 'password';
}

function isDirectory(item) {
    if (!item || !item.attributes) return false;
    const a = item.attributes;
    return (
        a.type === 'dir' ||
        a.type === 'directory' ||
        a.mode === 'dir' ||
        a.mode === 'directory' ||
        a.mode === 'd' ||
        a.is_directory === true ||
        a.isDir === true
    );
}

async function getServerList(domain, apiKey) {
    try {
        logToConsole('Mengambil daftar server...');
        const response = await axios.get(`${domain}/api/application/servers`, {
            headers: {
                'Accept': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            timeout: 30000
        });
        
        if (response.data && Array.isArray(response.data.data)) {
            const servers = response.data.data.map(server => ({
                identifier: server.attributes?.identifier || server.identifier,
                name: server.attributes?.name || server.name || 'Unknown Server',
                id: server.attributes?.id || server.id
            })).filter(server => server.identifier);
            
            logToConsole(`Berhasil mengambil ${servers.length} server`, 'success');
            return servers;
        }
        return [];
    } catch (error) {
        logToConsole(`Gagal mengambil daftar server: ${error.message}`, 'error');
        throw error;
    }
}

async function listFiles(domain, serverId, clientKey, directory = '/') {
    try {
        const response = await axios.get(`${domain}/api/client/servers/${serverId}/files/list`, {
            params: { directory },
            headers: {
                'Accept': 'application/json',
                'Authorization': `Bearer ${clientKey}`,
                'Content-Type': 'application/json'
            },
            timeout: 20000
        });
        
        return response.data?.data || [];
    } catch (error) {
        logToConsole(`Gagal membaca direktori ${directory}: ${error.message}`, 'error');
        return [];
    }
}

async function traverseDirectory(domain, serverId, clientKey, dir = '/', maxDepth = 5, currentDepth = 0) {
    if (currentDepth > maxDepth) return [];
    
    const items = await listFiles(domain, serverId, clientKey, dir);
    const foundFiles = [];
    
    for (const item of items) {
        const name = item.attributes?.name || item.name || '';
        const itemPath = (dir === '/' ? '' : dir) + '/' + name;
        const normalizedPath = itemPath.replace(/\/+/g, '/');
        
        // Check if it's a file we're looking for
        const lowerName = name.toLowerCase();
        if (lowerName === 'config.js' || 
            lowerName === 'settings.js' || 
            lowerName === 'settings' ||
            lowerName === 'config') {
            foundFiles.push({
                path: normalizedPath,
                name: name,
                serverId: serverId
            });
        }
        
        // If it's a directory, search recursively (skip node_modules and .git)
        if (isDirectory(item) && 
            !normalizedPath.includes('node_modules') && 
            !normalizedPath.includes('.git') &&
            !normalizedPath.includes('.cache')) {
            
            const subFiles = await traverseDirectory(
                domain, 
                serverId, 
                clientKey, 
                normalizedPath, 
                maxDepth, 
                currentDepth + 1
            );
            foundFiles.push(...subFiles);
        }
    }
    
    return foundFiles;
}

async function downloadFile(domain, serverId, clientKey, filePath) {
    try {
        const response = await axios.get(`${domain}/api/client/servers/${serverId}/files/download`, {
            params: { file: filePath },
            headers: {
                'Accept': 'application/json',
                'Authorization': `Bearer ${clientKey}`,
                'Content-Type': 'application/json'
            },
            timeout: 30000
        });
        
        if (response.data?.attributes?.url) {
            const fileResponse = await axios.get(response.data.attributes.url, {
                responseType: 'text',
                timeout: 30000
            });
            
            return fileResponse.data;
        }
    } catch (error) {
        logToConsole(`Gagal download file ${filePath}: ${error.message}`, 'error');
    }
    return null;
}

function searchKeywords(content, keywords) {
    if (!content) return [];
    
    const found = [];
    const keywordList = keywords.split(',').map(k => k.trim()).filter(k => k);
    
    for (const keyword of keywordList) {
        const regex = new RegExp(`${keyword}[^\\s"'\\\`,;]+`, 'gi');
        const matches = content.match(regex);
        if (matches) {
            found.push(...matches.map(match => ({ keyword, value: match })));
        }
    }
    
    return found;
}

function displayServerResults(server) {
    const serverResults = document.getElementById('serverResults');
    
    const serverCard = document.createElement('div');
    serverCard.className = 'server-card';
    serverCard.innerHTML = `
        <div class="card-body">
            <div class="d-flex justify-content-between align-items-start">
                <div>
                    <h5 class="card-title">
                        <i class="bi bi-server"></i> ${server.name}
                        <span class="badge bg-primary badge-custom ms-2">${server.files.length} file</span>
                    </h5>
                    <p class="card-text text-muted">
                        <small><i class="bi bi-hash"></i> ID: ${server.identifier}</small>
                    </p>
                </div>
                <div class="text-end">
                    <span class="badge ${server.status === 'completed' ? 'bg-success' : 'bg-warning'} badge-custom">
                        ${server.status === 'completed' ? '✓ Selesai' : '⏳ Memindai...'}
                    </span>
                    <div class="mt-1">
                        <small class="text-muted">${server.keysFound} kata kunci ditemukan</small>
                    </div>
                </div>
            </div>
            
            ${server.files.length > 0 ? `
                <div class="mt-3">
                    ${server.files.map(file => `
                        <div class="file-item">
                            <div class="d-flex justify-content-between align-items-center">
                                <div>
                                    <strong><i class="bi bi-file-earmark-text"></i> ${file.name}</strong>
                                    <div class="text-muted" style="font-size: 0.9em;">
                                        <code>${file.path}</code>
                                    </div>
                                </div>
                                <div>
                                    <span class="badge bg-info badge-custom">
                                        ${file.keysFound.length} keys
                                    </span>
                                    ${file.content ? `
                                        <button class="btn btn-sm btn-outline-primary ms-2" 
                                                onclick="showFileContent('${server.name}', '${file.path}', \`${escapeHtml(file.content)}\`)">
                                            <i class="bi bi-eye"></i> View
                                        </button>
                                    ` : ''}
                                </div>
                            </div>
                            
                            ${file.keysFound.length > 0 ? `
                                <div class="mt-2">
                                    <small class="text-muted">Kata kunci ditemukan:</small>
                                    <div class="d-flex flex-wrap mt-1">
                                        ${file.keysFound.map(key => `
                                            <span class="key-item">
                                                <span class="badge bg-secondary badge-custom me-1">${key.keyword}</span>
                                                ${key.value}
                                            </span>
                                        `).join('')}
                                    </div>
                                </div>
                            ` : `
                                <div class="mt-2">
                                    <span class="badge bg-light text-dark badge-custom">
                                        <i class="bi bi-exclamation-triangle"></i> Tidak ditemukan kata kunci
                                    </span>
                                </div>
                            `}
                        </div>
                    `).join('')}
                </div>
            ` : `
                <div class="alert alert-warning mt-3">
                    <i class="bi bi-exclamation-triangle"></i> Tidak ditemukan file yang cocok
                </div>
            `}
        </div>
    `;
    
    serverResults.appendChild(serverCard);
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showFileContent(serverName, filePath, content) {
    document.getElementById('fileContentTitle').textContent = 
        `${serverName} - ${filePath}`;
    document.getElementById('fileContent').textContent = content;
    
    const modal = new bootstrap.Modal(document.getElementById('fileContentModal'));
    modal.show();
}

function copyFileContent() {
    const content = document.getElementById('fileContent').textContent;
    navigator.clipboard.writeText(content).then(() => {
        alert('Konten file telah disalin ke clipboard!');
    });
}

async function scanServer(domain, clientKey, server, keywords) {
    try {
        logToConsole(`Memindai server: ${server.name} (${server.identifier})`, 'info');
        
        // Find files
        const files = await traverseDirectory(domain, server.identifier, clientKey);
        
        const serverResult = {
            ...server,
            files: [],
            status: 'scanning',
            keysFound: 0
        };
        
        let serverKeys = 0;
        
        // Process each file
        for (const file of files) {
            const content = await downloadFile(domain, server.identifier, clientKey, file.path);
            if (content) {
                const keys = searchKeywords(content, keywords);
                
                serverResult.files.push({
                    ...file,
                    content: content,
                    keysFound: keys,
                    keysCount: keys.length
                });
                
                serverKeys += keys.length;
                scanResults.totalKeys += keys.length;
            }
        }
        
        serverResult.keysFound = serverKeys;
        serverResult.status = 'completed';
        
        // Update statistics
        scanResults.totalFiles += files.length;
        scanResults.completedServers++;
        updateStatistics();
        
        // Display results
        displayServerResults(serverResult);
        
        // Add to scan results
        scanResults.servers.push(serverResult);
        
        logToConsole(`Selesai memindai ${server.name}: ${files.length} file, ${serverKeys} kata kunci`, 'success');
        
        return serverResult;
    } catch (error) {
        logToConsole(`Error scanning server ${server.name}: ${error.message}`, 'error');
        return {
            ...server,
            files: [],
            status: 'error',
            keysFound: 0,
            error: error.message
        };
    }
}

async function startScan() {
    // Get input values
    const domain = document.getElementById('domain').value.trim();
    const plta = document.getElementById('plta').value.trim();
    const pltc = document.getElementById('pltc').value.trim();
    const keywords = document.getElementById('keywords').value.trim();
    
    // Validate inputs
    if (!domain || !plta || !pltc) {
        alert('Harap isi semua field yang wajib diisi!');
        return;
    }
    
    // Reset previous scan
    resetScanner();
    showSection('loadingSpinner');
    
    // Start scan
    scanResults.startTime = new Date();
    
    try {
        // Get server list
        const servers = await getServerList(domain, plta);
        scanResults.totalServers = servers.length;
        updateStatistics();
        
        if (servers.length === 0) {
            logToConsole('Tidak ada server yang ditemukan', 'warning');
            showSection('resultSection');
            return;
        }
        
        logToConsole(`Memulai scan ${servers.length} server...`, 'info');
        
        // Scan each server
        for (let i = 0; i < servers.length; i++) {
            const server = servers[i];
            
            // Update progress
            const progress = ((i + 1) / servers.length) * 100;
            updateProgress(progress, `Memindai server ${i + 1}/${servers.length}: ${server.name}`);
            
            // Scan server
            await scanServer(domain, pltc, server, keywords);
        }
        
        // Scan completed
        scanResults.endTime = new Date();
        const duration = (scanResults.endTime - scanResults.startTime) / 1000;
        
        logToConsole(`✅ Scan selesai! Durasi: ${duration.toFixed(2)} detik`, 'success');
        logToConsole(`📊 Statistik akhir:`, 'info');
        logToConsole(`   • Total Server: ${scanResults.totalServers}`, 'info');
        logToConsole(`   • File Ditemukan: ${scanResults.totalFiles}`, 'info');
        logToConsole(`   • Kata Kunci: ${scanResults.totalKeys}`, 'info');
        
        // Show results section
        showSection('resultSection');
        
        // Add summary alert
        const summaryAlert = `
            <div class="alert alert-success">
                <h5><i class="bi bi-check-circle"></i> Scan Selesai!</h5>
                <p><strong>Statistik:</strong></p>
                <ul>
                    <li>Total Server: ${scanResults.totalServers}</li>
                    <li>File Ditemukan: ${scanResults.totalFiles}</li>
                    <li>Kata Kunci: ${scanResults.totalKeys}</li>
                    <li>Durasi: ${duration.toFixed(2)} detik</li>
                    <li>Selesai: ${scanResults.endTime.toLocaleString()}</li>
                </ul>
            </div>
        `;
        
        document.getElementById('serverResults').insertAdjacentHTML('afterbegin', summaryAlert);
        
    } catch (error) {
        logToConsole(`Scan gagal: ${error.message}`, 'error');
        showSection('resultSection');
        
        document.getElementById('serverResults').innerHTML = `
            <div class="alert alert-danger">
                <h5><i class="bi bi-exclamation-triangle"></i> Scan Gagal</h5>
                <p>${error.message}</p>
                <button class="btn btn-warning mt-2" onclick="showSection('formSection')">
                    <i class="bi bi-arrow-left"></i> Kembali ke Form
                </button>
            </div>
        `;
    }
}

// Scroll to top functionality
window.addEventListener('scroll', () => {
    const scrollBtn = document.getElementById('scrollToTop');
    if (window.scrollY > 300) {
        scrollBtn.style.display = 'flex';
    } else {
        scrollBtn.style.display = 'none';
    }
});

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    logToConsole('Scanner Web siap digunakan');
    logToConsole('Isi form untuk memulai scan', 'info');
    
    // Auto-save form data to localStorage
    const formInputs = ['domain', 'plta', 'pltc', 'keywords'];
    formInputs.forEach(id => {
        const input = document.getElementById(id);
        const saved = localStorage.getItem(`scanner_${id}`);
        if (saved && input) {
            input.value = saved;
        }
        
        input?.addEventListener('input', () => {
            localStorage.setItem(`scanner_${id}`, input.value);
        });
    });
});