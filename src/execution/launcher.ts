/* v8 ignore start */
import { exec, spawn } from 'child_process';
/* v8 ignore stop */

export interface PreparedApplicationResult {
  url: string;
  browserLaunched: boolean;
  clipboardStaged: boolean;
}

export class LauncherService {
  constructor(private platform: NodeJS.Platform = process.platform) {}

  getPlatform(): NodeJS.Platform {
    return this.platform;
  }

  async launchBrowser(url: string): Promise<boolean> {
    if (!this.isValidUrl(url)) {
      return false;
    }

    let cmd: string;
    if (this.platform === 'win32') {
      cmd = `start "" "${url}"`;
    } else if (this.platform === 'darwin') {
      cmd = `open "${url}"`;
    } else if (this.platform === 'linux') {
      cmd = `xdg-open "${url}"`;
    } else {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      exec(cmd, (err) => {
        if (err) {
          resolve(false);
        } else {
          resolve(true);
        }
      });
    });
  }

  async copyToClipboard(text: string): Promise<boolean> {
    if (this.platform === 'win32') {
      return this.spawnPipe('clip', [], text);
    } else if (this.platform === 'darwin') {
      return this.spawnPipe('pbcopy', [], text);
    } else if (this.platform === 'linux') {
      const xclipSuccess = await this.spawnPipe('xclip', ['-selection', 'clipboard'], text);
      if (xclipSuccess) {
        return true;
      }
      return this.spawnPipe('xsel', ['-b', '-i'], text);
    } else {
      return false;
    }
  }

  async prepareApplication(url: string, proposalText: string): Promise<PreparedApplicationResult> {
    const [browserLaunched, clipboardStaged] = await Promise.all([
      this.launchBrowser(url),
      this.copyToClipboard(proposalText),
    ]);

    return {
      url,
      browserLaunched,
      clipboardStaged,
    };
  }

  private isValidUrl(url: string): boolean {
    if (!url || typeof url !== 'string') return false;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  private spawnPipe(command: string, args: string[], text: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (result: boolean) => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };

      try {
        const proc = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'] });

        proc.on('error', () => {
          finish(false);
        });

        proc.on('close', (code) => {
          finish(code === 0);
        });

        proc.stdin.on('error', () => {
          finish(false);
        });

        proc.stdin.write(text, 'utf-8', (err) => {
          if (err) {
            finish(false);
          } else {
            proc.stdin.end();
          }
        });
      } catch {
        finish(false);
      }
    });
  }
}
