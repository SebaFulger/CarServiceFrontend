type Values = Record<string, unknown>;
type Listener = (event: unknown) => void;

interface Bridge {
  readonly PluginHeaders: readonly { name: string; methods: { name: string; rtype: string }[] }[];
  readonly nativePromise: (plugin: string, method: string, options?: Values) => Promise<unknown>;
  readonly nativeCallback: (
    plugin: string,
    method: string,
    options: Values,
    callback: Listener,
  ) => Promise<string>;
}

const METHODS = {
  App: ['minimizeApp'],
  AppWindow: ['setTheme', 'setSecret', 'setOpen'],
  BiometricAuthNative: ['checkBiometry', 'internalAuthenticate'],
  Filesystem: ['stat', 'readFile', 'readdir', 'writeFile', 'deleteFile', 'rmdir'],
  PhoneSystem: [
    'deletePhotos',
    'clearCaches',
    'areMessagesShown',
    'letMessagesIn',
    'openNotificationSettings',
  ],
  PushNotifications: [
    'checkPermissions',
    'requestPermissions',
    'register',
    'unregister',
    'createChannel',
    'removeAllDeliveredNotifications',
  ],
  SecureStorage: [
    'internalGetItem',
    'internalSetItem',
    'internalRemoveItem',
    'internalClearItemsWithPrefix',
    'internalGetPrefixedKeys',
  ],
  Share: ['share'],
  TextReader: ['read', 'camera'],
} as const;

const NO_FILE = 'OS-PLUG-FILE-0008';
const PREFIX = 'capacitor-storage_';

/**
 * Stands in for the native half of the phone, where Capacitor's bridge meets the page. The code of the plugins that runs in
 * the page is the real one. Create it first, and load whatever uses a plugin with `import()` after that: Capacitor looks
 * at the bridge only once.
 */
export class FakePhone {
  /** Keychain or Keystore. */
  readonly vault = new Map<string, string>();
  readonly access = new Set<unknown>();
  readonly files = new Map<string, Values>();
  readonly calls: { readonly method: string; readonly options: Values }[] = [];
  /** What a person does when asked for a finger: the code of the error, or nothing if it is theirs. */
  finger = '';
  hasCode = true;
  /** How long the phone takes to say whether it has a code. */
  slowness = 0;
  shareIsClosed = false;
  vaultFails = false;
  /** Whether the person lets the app use the camera. */
  camera: 'allowed' | 'unknown' | 'refused' = 'allowed';
  /** Lets a test do something while a file is on its way. */
  beforeWriting: (path: string) => Promise<void> = () => Promise.resolve();
  /** Files that are there, but that the phone does not hand out. */
  readonly unreadable = new Set<string>();
  /** Whether the system shows notifications, and what the person says when it asks. */
  notifications: 'prompt' | 'granted' | 'denied' = 'prompt';
  allowsNotifications = true;
  /** Android: false if they are switched off in the settings, whatever the permission says. */
  showsNotifications = true;
  /** What stands in the next photo. */
  text: string[][] = [];
  private readonly listeners = new Map<string, Listener[]>();

  constructor(readonly platform: 'ios' | 'android') {
    const bridge: Bridge = {
      PluginHeaders: Object.entries(METHODS).map(([name, methods]) => ({
        name,
        methods: [
          ...methods.map((method) => ({ name: method, rtype: 'promise' })),
          { name: 'addListener', rtype: 'callback' },
          { name: 'removeListener', rtype: 'callback' },
        ],
      })),
      nativePromise: async (_plugin, method, options = {}) => {
        await Promise.resolve();
        this.calls.push({ method, options });
        if (method === 'writeFile') {
          await this.beforeWriting(options['path'] as string);
        }
        return this.answer(method, options);
      },
      nativeCallback: (_plugin, _method, options, callback) => {
        const event = options['eventName'] as string;
        this.listeners.set(event, [...(this.listeners.get(event) ?? []), callback]);
        return Promise.resolve(event);
      },
    };
    Object.assign(globalThis, {
      Capacitor: bridge,
      ...(platform === 'ios'
        ? { webkit: { messageHandlers: { bridge: {} } } }
        : { androidBridge: {} }),
    });
    // jsdom knows no modal dialogs.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  }

  /** What an entry of the vault holds, or nothing. */
  kept(name: string): unknown {
    const value = this.vault.get(PREFIX + name);
    return value === undefined ? undefined : JSON.parse(value);
  }

  keep(name: string, value: unknown): void {
    this.vault.set(PREFIX + name, JSON.stringify(value));
  }

  /** Something happens on the phone. */
  tell(event: string, data: unknown = {}): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener(data);
    }
  }

  called(method: string): Values[] {
    return this.calls.filter((call) => call.method === method).map(({ options }) => options);
  }

  /** The next test starts with a phone that has just installed the app. */
  reset(): void {
    this.vault.clear();
    this.files.clear();
    this.unreadable.clear();
    this.beforeWriting = () => Promise.resolve();
    this.listeners.clear();
    this.calls.length = 0;
    this.finger = '';
    this.hasCode = true;
    this.slowness = 0;
    this.shareIsClosed = false;
    this.vaultFails = false;
    this.camera = 'allowed';
    this.notifications = 'prompt';
    this.allowsNotifications = true;
    this.showsNotifications = true;
    this.text = [];
  }

  private answer(method: string, options: Values): unknown {
    const key = options['prefixedKey'] as string;
    const path = `${String(options['directory'])}/${String(options['path'])}`;
    if (this.vaultFails && method === 'internalGetItem') {
      throw failure('osError');
    }
    switch (method) {
      case 'internalGetItem':
        return { data: this.vault.get(key) ?? null };
      case 'internalSetItem':
        this.vault.set(key, options['data'] as string);
        this.access.add(options['access']);
        return undefined;
      case 'internalRemoveItem':
        return { success: this.vault.delete(key) };
      case 'internalClearItemsWithPrefix':
        this.vault.clear();
        return undefined;
      case 'stat':
        if (!this.files.has(path)) {
          throw failure(NO_FILE);
        }
        return {};
      case 'writeFile':
        this.files.set(path, { ...options, mtime: Date.now() });
        return { uri: `file:///${path}` };
      case 'readFile':
        if (!this.files.has(path) || this.unreadable.has(path)) {
          throw failure(NO_FILE);
        }
        return { data: this.files.get(path)?.['data'] };
      case 'readdir': {
        const inside = [...this.files.keys()].filter((file) => file.startsWith(`${path}/`));
        const names = inside.map((file) => file.slice(path.length + 1).split('/')[0]);
        return {
          files: [...new Set(names)].map((name) => ({
            name,
            mtime: this.files.get(`${path}/${name}`)?.['mtime'] ?? 0,
          })),
        };
      }
      case 'deleteFile':
        this.files.delete(path);
        return undefined;
      case 'rmdir':
        for (const file of this.files.keys()) {
          if (file.startsWith(`${path}/`)) {
            this.files.delete(file);
          }
        }
        return undefined;
      case 'checkBiometry':
        return new Promise((answer) => {
          setTimeout(() => {
            answer({ deviceIsSecure: this.hasCode });
          }, this.slowness);
        });
      case 'internalAuthenticate':
        if (this.finger !== '') {
          throw failure(this.finger);
        }
        return undefined;
      case 'requestPermissions':
        this.notifications = this.allowsNotifications ? 'granted' : 'denied';
        return { receive: this.notifications };
      case 'checkPermissions':
        return { receive: this.notifications };
      case 'areMessagesShown':
        return { shown: this.showsNotifications };
      case 'register':
        this.tell('registration', { value: 'address-1' });
        return undefined;
      case 'camera':
        return { state: this.camera };
      case 'read':
        return { passes: this.text };
      case 'share':
        if (this.shareIsClosed) {
          throw new Error('Share canceled');
        }
        return {};
      default:
        return undefined;
    }
  }
}

/** The bridge makes its errors out of the class that Capacitor leaves with it. */
function failure(code: string): Error {
  const { Exception } = (
    globalThis as unknown as {
      Capacitor: { Exception: new (message: string, code: string) => Error };
    }
  ).Capacitor;
  return new Exception(code, code);
}
