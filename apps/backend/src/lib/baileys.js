import path from 'node:path';
import makeWASocketImport, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import qrcode from 'qrcode-terminal';
import { logger } from './logger.js';

const AUTH_STATE_DIR = path.resolve(process.cwd(), 'auth_info_baileys');
const RECONNECT_DELAY_MS = 3000;

let sock = null;
let connected = false;
let initializing = false;
let reconnectTimer = null;

function resolveMakeWASocket() {
  if (typeof makeWASocketImport === 'function') {
    return makeWASocketImport;
  }
  if (typeof makeWASocketImport?.default === 'function') {
    return makeWASocketImport.default;
  }
  throw new Error('Unable to resolve makeWASocket from @whiskeysockets/baileys');
}

/**
 * Returns whether the WhatsApp OTP socket is currently connected.
 */
export function isWhatsAppConnected() {
  return Boolean(connected && sock);
}

/**
 * Initialize lightweight singleton Baileys WhatsApp socket (no Chromium/Puppeteer).
 */
export async function initWhatsAppBot() {
  if (initializing || isWhatsAppConnected()) {
    return;
  }

  initializing = true;

  try {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_STATE_DIR);
    let version;

    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest?.version;
    } catch {
      version = undefined;
    }

    const silentBaileysLogger = logger.child({ module: 'baileys' }, { level: 'silent' });
    const createSocket = resolveMakeWASocket();

    const instance = createSocket({
      auth: state,
      ...(version ? { version } : {}),
      logger: silentBaileysLogger,
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false
    });

    sock = instance;

    instance.ev.on('creds.update', saveCreds);

    instance.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        qrcode.generate(qr, { small: true });
        logger.info('Scan WhatsApp QR code in terminal to connect OTP bot');
      }

      if (connection === 'open') {
        connected = true;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        logger.info('WhatsApp OTP bot connected');
      }

      if (connection === 'close') {
        connected = false;
        if (sock === instance) {
          sock = null;
        }

        const statusCode =
          lastDisconnect?.error instanceof Boom
            ? lastDisconnect.error.output?.statusCode
            : new Boom(lastDisconnect?.error)?.output?.statusCode;

        const isLoggedOut = statusCode === DisconnectReason.loggedOut;

        if (isLoggedOut) {
          logger.warn(
            'WhatsApp OTP bot logged out. Delete auth_info_baileys/ and restart to re-scan QR code.'
          );
          return;
        }

        logger.warn(
          { statusCode },
          'WhatsApp OTP bot connection closed; scheduling automatic reconnect'
        );

        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            initWhatsAppBot().catch((err) => {
              logger.error({ err }, 'WhatsApp OTP bot reconnect failed');
            });
          }, RECONNECT_DELAY_MS);
        }
      }
    });
  } catch (err) {
    connected = false;
    sock = null;
    logger.error({ err }, 'Failed to initialize WhatsApp OTP bot');
  } finally {
    initializing = false;
  }
}

/**
 * Send a 6-digit OTP verification message via WhatsApp.
 *
 * @param {string} normalizedPhone - Indonesian number in 628xxx format
 * @param {string} otpCode - 6-digit numeric OTP
 * @param {string} storeName - Active tenant storefront name
 */
export async function sendWhatsAppOtp(normalizedPhone, otpCode, storeName) {
  if (!isWhatsAppConnected()) {
    const err = new Error('WhatsApp verification service is temporarily unavailable');
    err.statusCode = 503;
    throw err;
  }

  const jid = `${normalizedPhone}@s.whatsapp.net`;
  const safeStore = String(storeName || 'Store').trim();
  const text = [
    `*${safeStore}*`,
    '',
    `Your verification code is: *${otpCode}*`,
    '',
    'This code expires in 5 minutes. Never share this code with anyone.'
  ].join('\n');

  await sock.sendMessage(jid, { text });
}
