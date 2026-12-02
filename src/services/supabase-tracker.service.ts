import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppSettings,
  MeterReading,
  ReadingWithPhoto,
  UserProfile,
  UserRole,
} from '../types/energy';
import {
  aggregateByDay,
  computeDashboardKpis,
  recalculateChronologicalSeries,
  roundCost,
  roundKwh,
  sortReadingsChronological,
  sortReadingsNewestFirst,
} from '../lib/consumption';

const PHOTO_BUCKET = 'meter-photos';
const SIGNED_URL_TTL_SECONDS = 3600;

interface ReadingRowDb {
  id: string;
  reading_date: string;
  meter_reading: number | string;
  kwh_delta: number | string;
  rate_applied: number | string;
  cost: number | string;
  is_meter_reset: boolean;
  photo_path: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface SettingsRowDb {
  id: number;
  kwh_rate: number | string;
  currency_symbol: string;
  night_session_label: string;
  updated_at: string;
}

function mapReadingRow(row: ReadingRowDb): MeterReading {
  return {
    id: row.id,
    reading_date: row.reading_date,
    meter_reading: Number(row.meter_reading),
    kwh_delta: Number(row.kwh_delta),
    rate_applied: Number(row.rate_applied),
    cost: Number(row.cost),
    is_meter_reset: Boolean(row.is_meter_reset),
    photo_path: row.photo_path ?? null,
    notes: row.notes ?? null,
    created_by: row.created_by ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapSettingsRow(row: SettingsRowDb): AppSettings {
  return {
    id: row.id,
    kwh_rate: Number(row.kwh_rate) > 0 ? Number(row.kwh_rate) : 0.25,
    currency_symbol: row.currency_symbol || '$',
    night_session_label:
      row.night_session_label || 'Sesión nocturna (8:30 PM – 2:00 AM)',
    updated_at: row.updated_at,
  };
}

const DEFAULT_SETTINGS: AppSettings = {
  id: 1,
  kwh_rate: 0.25,
  currency_symbol: '$',
  night_session_label: 'Sesión nocturna (8:30 PM – 2:00 AM)',
  updated_at: '',
};

@Injectable({ providedIn: 'root' })
export class SupabaseTrackerService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private client: SupabaseClient | null = null;
  private initialized = false;

  readonly isConfigured = signal<boolean>(true);
  readonly authReady = signal<boolean>(false);
  readonly loadingData = signal<boolean>(false);
  readonly busy = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly session = signal<Session | null>(null);
  readonly profile = signal<UserProfile | null>(null);
  readonly settings = signal<AppSettings>(DEFAULT_SETTINGS);
  readonly readings = signal<ReadingWithPhoto[]>([]);

  readonly role = computed<UserRole>(() => this.profile()?.role ?? 'consultor');
  readonly isGestor = computed<boolean>(() => this.role() === 'gestor');
  readonly isAuthenticated = computed<boolean>(() => this.session() !== null);

  readonly readingsNewestFirst = computed<ReadingWithPhoto[]>(() =>
    sortReadingsNewestFirst(this.readings()),
  );
  readonly readingsChronological = computed<ReadingWithPhoto[]>(() =>
    sortReadingsChronological(this.readings()),
  );
  readonly dailyAggregations = computed(() => aggregateByDay(this.readings()));
  readonly kpis = computed(() => computeDashboardKpis(this.readings()));

  async init(): Promise<void> {
    if (!this.isBrowser || this.initialized) return;
    this.initialized = true;

    const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
    const supabaseKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      this.isConfigured.set(false);
      this.authReady.set(true);
      return;
    }

    this.client = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });

    const { data, error } = await this.client.auth.getSession();
    if (error) {
      this.errorMessage.set(error.message);
    }

    this.session.set(data.session ?? null);

    if (data.session) {
      await this.loadWorkspaceData(data.session.user.id);
    }

    this.authReady.set(true);

    this.client.auth.onAuthStateChange((_event, nextSession) => {
      const previousUserId = this.session()?.user.id;
      this.session.set(nextSession);

      if (!nextSession) {
        this.profile.set(null);
        this.readings.set([]);
        this.settings.set(DEFAULT_SETTINGS);
        return;
      }

      if (nextSession.user.id !== previousUserId) {
        void this.loadWorkspaceData(nextSession.user.id);
      }
    });
  }

  private getClientOrThrow(): SupabaseClient {
    if (!this.client) {
      throw new Error('Supabase no está configurado en las variables de entorno.');
    }
    return this.client;
  }

  async signIn(email: string, password: string): Promise<void> {
    const client = this.getClientOrThrow();
    this.busy.set(true);
    this.errorMessage.set(null);

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      this.session.set(data.session);
      if (data.session) {
        await this.loadWorkspaceData(data.session.user.id);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async signUp(email: string, password: string, fullName: string): Promise<string> {
    const client = this.getClientOrThrow();
    this.busy.set(true);
    this.errorMessage.set(null);

    try {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
        },
      });
      if (error) throw error;

      if (data.session) {
        this.session.set(data.session);
        await this.loadWorkspaceData(data.session.user.id);
        return 'Cuenta creada e iniciada correctamente (rol inicial: Consultor).';
      }

      return 'Revisa tu correo electrónico para confirmar tu cuenta antes de iniciar sesión.';
    } finally {
      this.busy.set(false);
    }
  }

  async signOut(): Promise<void> {
    if (!this.client) return;
    await this.client.auth.signOut();
    this.session.set(null);
    this.profile.set(null);
    this.readings.set([]);
  }

  async refreshAll(): Promise<void> {
    const userId = this.session()?.user.id;
    if (!userId) return;
    await this.loadWorkspaceData(userId);
  }

  private async loadWorkspaceData(userId: string): Promise<void> {
    const client = this.getClientOrThrow();
    this.loadingData.set(true);
    this.errorMessage.set(null);

    try {
      const [profileRes, settingsRes, readingsRes] = await Promise.all([
        client.from('profiles').select('*').eq('id', userId).maybeSingle(),
        client.from('settings').select('*').eq('id', 1).maybeSingle(),
        client
          .from('readings')
          .select('*')
          .order('reading_date', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

      if (profileRes.error) throw profileRes.error;
      if (settingsRes.error) throw settingsRes.error;
      if (readingsRes.error) throw readingsRes.error;

      if (profileRes.data) {
        this.profile.set(profileRes.data as UserProfile);
      } else {
        this.profile.set({
          id: userId,
          email: this.session()?.user.email ?? null,
          full_name: null,
          role: 'consultor',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      if (settingsRes.data) {
        this.settings.set(mapSettingsRow(settingsRes.data as SettingsRowDb));
      } else {
        this.settings.set(DEFAULT_SETTINGS);
      }

      const rawList = ((readingsRes.data ?? []) as ReadingRowDb[]).map(mapReadingRow);
      const signedList = await this.attachSignedPhotoUrls(rawList);
      this.readings.set(signedList);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error al sincronizar datos con Supabase.';
      this.errorMessage.set(msg);
    } finally {
      this.loadingData.set(false);
    }
  }

  private async attachSignedPhotoUrls(
    items: readonly MeterReading[],
  ): Promise<ReadingWithPhoto[]> {
    const client = this.client;
    if (!client) {
      return items.map((item) => ({ ...item, signed_photo_url: null }));
    }

    const paths = Array.from(
      new Set(
        items
          .map((item) => item.photo_path)
          .filter((path): path is string => Boolean(path)),
      ),
    );

    const urlByPath = new Map<string, string>();
    if (paths.length > 0) {
      const { data, error } = await client.storage
        .from(PHOTO_BUCKET)
        .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

      if (!error && data) {
        for (const entry of data) {
          if (entry.path && entry.signedUrl) {
            urlByPath.set(entry.path, entry.signedUrl);
          }
        }
      }
    }

    return items.map((item) => ({
      ...item,
      signed_photo_url: item.photo_path
        ? (urlByPath.get(item.photo_path) ?? null)
        : null,
    }));
  }

  private async uploadPhotoBlob(
    blob: Blob,
    readingDate: string,
    mimeType: string,
  ): Promise<string> {
    const client = this.getClientOrThrow();
    const ext = mimeType === 'image/jpeg' ? 'jpg' : 'webp';
    const uuid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const storagePath = `readings/${readingDate}/${uuid}.${ext}`;

    const { error } = await client.storage.from(PHOTO_BUCKET).upload(storagePath, blob, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '3600',
    });

    if (error) {
      throw new Error(`No se pudo subir la foto del medidor: ${error.message}`);
    }

    return storagePath;
  }

  private async removePhotoObject(path: string | null): Promise<void> {
    if (!path || !this.client) return;
    await this.client.storage.from(PHOTO_BUCKET).remove([path]);
  }

  async createReading(payload: {
    reading_date: string;
    meter_reading: number;
    is_meter_reset: boolean;
    notes: string | null;
    photoBlob?: Blob | null;
    photoMimeType?: string;
  }): Promise<void> {
    if (!this.isGestor()) {
      throw new Error('Solo el rol Gestor puede registrar lecturas.');
    }

    const client = this.getClientOrThrow();
    this.busy.set(true);
    this.errorMessage.set(null);

    let uploadedPath: string | null = null;

    try {
      if (payload.photoBlob) {
        uploadedPath = await this.uploadPhotoBlob(
          payload.photoBlob,
          payload.reading_date,
          payload.photoMimeType ?? 'image/webp',
        );
      }

      const currentRate = this.settings().kwh_rate;
      const { data: inserted, error: insertError } = await client
        .from('readings')
        .insert({
          reading_date: payload.reading_date,
          meter_reading: roundKwh(payload.meter_reading),
          kwh_delta: 0,
          rate_applied: currentRate,
          cost: 0,
          is_meter_reset: payload.is_meter_reset,
          photo_path: uploadedPath,
          notes: payload.notes?.trim() || null,
        })
        .select('*')
        .single();

      if (insertError) throw insertError;

      const nextList = [...this.readings(), mapReadingRow(inserted as ReadingRowDb)];
      await this.persistChronologicalRecalculation(nextList, currentRate);
      await this.refreshAll();
    } catch (err) {
      if (uploadedPath) {
        await this.removePhotoObject(uploadedPath);
      }
      throw err;
    } finally {
      this.busy.set(false);
    }
  }

  async updateReading(
    readingId: string,
    payload: {
      reading_date: string;
      meter_reading: number;
      is_meter_reset: boolean;
      notes: string | null;
      photoBlob?: Blob | null;
      photoMimeType?: string;
      removeExistingPhoto?: boolean;
    },
  ): Promise<void> {
    if (!this.isGestor()) {
      throw new Error('Solo el rol Gestor puede editar lecturas.');
    }

    const client = this.getClientOrThrow();
    const existing = this.readings().find((r) => r.id === readingId);
    if (!existing) {
      throw new Error('Lectura no encontrada.');
    }

    this.busy.set(true);
    this.errorMessage.set(null);

    let newPhotoPath: string | null = existing.photo_path;
    let uploadedNewPath: string | null = null;

    try {
      if (payload.photoBlob) {
        uploadedNewPath = await this.uploadPhotoBlob(
          payload.photoBlob,
          payload.reading_date,
          payload.photoMimeType ?? 'image/webp',
        );
        newPhotoPath = uploadedNewPath;
      } else if (payload.removeExistingPhoto) {
        newPhotoPath = null;
      }

      const { data: updated, error: updateError } = await client
        .from('readings')
        .update({
          reading_date: payload.reading_date,
          meter_reading: roundKwh(payload.meter_reading),
          is_meter_reset: payload.is_meter_reset,
          notes: payload.notes?.trim() || null,
          photo_path: newPhotoPath,
        })
        .eq('id', readingId)
        .select('*')
        .single();

      if (updateError) throw updateError;

      // Limpiar foto anterior si fue reemplazada o eliminada
      if (existing.photo_path && existing.photo_path !== newPhotoPath) {
        await this.removePhotoObject(existing.photo_path);
      }

      const mappedUpdated = mapReadingRow(updated as ReadingRowDb);
      const nextList = this.readings().map((item) =>
        item.id === readingId ? mappedUpdated : item,
      );

      await this.persistChronologicalRecalculation(
        nextList,
        this.settings().kwh_rate,
      );
      await this.refreshAll();
    } catch (err) {
      if (uploadedNewPath) {
        await this.removePhotoObject(uploadedNewPath);
      }
      throw err;
    } finally {
      this.busy.set(false);
    }
  }

  async deleteReading(readingId: string): Promise<void> {
    if (!this.isGestor()) {
      throw new Error('Solo el rol Gestor puede eliminar lecturas.');
    }

    const client = this.getClientOrThrow();
    const existing = this.readings().find((r) => r.id === readingId);

    this.busy.set(true);
    this.errorMessage.set(null);

    try {
      const { error } = await client.from('readings').delete().eq('id', readingId);
      if (error) throw error;

      if (existing?.photo_path) {
        await this.removePhotoObject(existing.photo_path);
      }

      const remaining = this.readings().filter((r) => r.id !== readingId);
      await this.persistChronologicalRecalculation(
        remaining,
        this.settings().kwh_rate,
      );
      await this.refreshAll();
    } finally {
      this.busy.set(false);
    }
  }

  async importReadingsBatch(
    rows: ReadonlyArray<{
      reading_date: string;
      meter_reading: number;
      is_meter_reset: boolean;
    }>,
  ): Promise<number> {
    if (!this.isGestor()) {
      throw new Error('Solo el rol Gestor puede importar históricos.');
    }
    if (rows.length === 0) return 0;

    const client = this.getClientOrThrow();
    const currentRate = this.settings().kwh_rate;
    this.busy.set(true);
    this.errorMessage.set(null);

    try {
      const insertPayload = rows.map((row) => ({
        reading_date: row.reading_date,
        meter_reading: roundKwh(row.meter_reading),
        kwh_delta: 0,
        rate_applied: currentRate,
        cost: 0,
        is_meter_reset: row.is_meter_reset,
        notes: 'Importado desde Excel/CSV',
      }));

      const { data: inserted, error } = await client
        .from('readings')
        .insert(insertPayload)
        .select('*');

      if (error) throw error;

      const combined = [
        ...this.readings(),
        ...((inserted ?? []) as ReadingRowDb[]).map(mapReadingRow),
      ];

      await this.persistChronologicalRecalculation(combined, currentRate);
      await this.refreshAll();
      return inserted?.length ?? rows.length;
    } finally {
      this.busy.set(false);
    }
  }

  async updateKwhRate(newRate: number, applyToExisting: boolean): Promise<void> {
    if (!this.isGestor()) {
      throw new Error('Solo el rol Gestor puede modificar la tarifa.');
    }
    if (!Number.isFinite(newRate) || newRate <= 0) {
      throw new Error('La tarifa por kWh debe ser mayor que cero.');
    }

    const client = this.getClientOrThrow();
    const cleanRate = roundCost(newRate);
    this.busy.set(true);
    this.errorMessage.set(null);

    try {
      const { error } = await client
        .from('settings')
        .upsert(
          {
            id: 1,
            kwh_rate: cleanRate,
            updated_by: this.session()?.user.id ?? null,
          },
          { onConflict: 'id' },
        );

      if (error) throw error;

      if (applyToExisting && this.readings().length > 0) {
        await this.persistChronologicalRecalculation(
          this.readings(),
          cleanRate,
          cleanRate,
        );
      }

      await this.refreshAll();
    } finally {
      this.busy.set(false);
    }
  }

  private async persistChronologicalRecalculation(
    items: readonly MeterReading[],
    fallbackRate: number,
    overrideRate?: number,
  ): Promise<void> {
    const client = this.getClientOrThrow();
    const patches = recalculateChronologicalSeries(
      items,
      fallbackRate,
      overrideRate,
    );
    const changed = patches.filter((patch) => patch.changed);

    if (changed.length === 0) return;

    // Actualizaciones secuenciales en lotes pequeños para respetar orden e integridad
    const chunkSize = 10;
    for (let i = 0; i < changed.length; i += chunkSize) {
      const chunk = changed.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (patch) => {
          const { error } = await client
            .from('readings')
            .update({
              kwh_delta: patch.kwh_delta,
              rate_applied: patch.rate_applied,
              cost: patch.cost,
              is_meter_reset: patch.is_meter_reset,
            })
            .eq('id', patch.id);

          if (error) throw error;
        }),
      );
    }
  }
}
