import { Injectable } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../../config/env.schema';

@Injectable()
export class StorageService {
  private readonly baseDir: string;

  constructor() {
    const env = loadEnv();
    this.baseDir = path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR);
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  async putObject(relativePath: string, content: Buffer | string): Promise<string> {
    const safeRel = relativePath.replace(/^[/\\]+/, '').replace(/\.\./g, '');
    const fullPath = path.join(this.baseDir, safeRel);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
    return fullPath;
  }

  async readObject(fullOrRelativePath: string): Promise<Buffer> {
    const target = path.isAbsolute(fullOrRelativePath)
      ? fullOrRelativePath
      : path.join(this.baseDir, fullOrRelativePath);
    return fs.readFileSync(target);
  }
}
