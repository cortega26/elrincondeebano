// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi, productA } from './harness.tsx';
import { CommsPage } from '@web/app/routes/CommsPage.tsx';
import {
  loadDraft,
  saveDraft,
  stripEmpty,
  errorMessage,
  relativeTime,
  ADHOC_ID,
  EMPTY_DRAFT,
} from '@web/app/comms/useCommsWorkspace.ts';
import { ApiRequestError } from '@web/api/requestCore.ts';
import { textHash } from '@shared/comms.ts';

const baseCommsDoc = {
  schema_version: 1,
  rev: 3,
  updated_at: '2026-12-05T10:00:00.000Z',
  destinations: [
    {
      id: 'dest-1',
      alias: 'Grupo Vecinos',
      is_group: true,
      phone: '',
    },
    {
      id: 'dest-2',
      alias: 'María',
      is_group: false,
      phone: '56912345678',
    },
  ],
  templates: [
    {
      id: 'tpl-1',
      title: 'Promo semanal',
      kind: 'mensaje',
      body: 'Hola vecinos, hoy tenemos {producto} a {precio}.',
      favorite: true,
      archived: false,
      images: [],
      tags: ['promo'],
      updated_at: '2026-12-05T09:00:00.000Z',
    },
    {
      id: 'tpl-2',
      title: 'Respuesta horario',
      kind: 'respuesta',
      body: 'Hola {nombre}, atendemos hasta las 21:00.',
      favorite: false,
      archived: false,
      images: [],
      tags: ['horario'],
      updated_at: '2026-12-05T09:00:00.000Z',
    },
    {
      id: 'tpl-arch',
      title: 'Navidad pasada',
      kind: 'mensaje',
      body: 'Feliz navidad',
      favorite: false,
      archived: true,
      images: [],
      tags: [],
      updated_at: '2025-12-25T09:00:00.000Z',
    },
  ],
  activity: [
    {
      id: 'act-1',
      at: '2026-12-05T08:00:00.000Z',
      template_id: 'tpl-1',
      template_title: 'Promo semanal',
      destination_id: 'dest-1',
      destination_alias: 'Grupo Vecinos',
      text_hash: 'abc',
      status: 'confirmed',
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockApi.getComms.mockResolvedValue(structuredClone(baseCommsDoc));
  mockApi.saveComms.mockImplementation(async (doc: typeof baseCommsDoc) => ({
    ...doc,
    rev: (doc.rev ?? 0) + 1,
  }));
  mockApi.getProducts.mockResolvedValue({
    items: [productA],
    total: 1,
    page: 1,
    limit: 20,
  });
});

describe('useCommsWorkspace helpers', () => {
  test('loadDraft/saveDraft strips personal fields and handles invalid JSON', () => {
    saveDraft({
      ...EMPTY_DRAFT,
      templateId: 'tpl-1',
      destinationId: ADHOC_ID,
      adhocPhone: '+56999999999',
      values: { nombre: 'Ana', producto: 'Café' },
      text: 'Hola',
      edited: true,
    });
    const loaded = loadDraft();
    expect(loaded.templateId).toBe('tpl-1');
    expect(loaded.destinationId).toBeNull();
    expect(loaded.adhocPhone).toBe('');
    expect(loaded.values).toEqual({ producto: 'Café' });

    localStorage.setItem('cm-comms-draft-v1', '{bad-json');
    expect(loadDraft()).toEqual(EMPTY_DRAFT);
  });

  test('stripEmpty, errorMessage, and relativeTime handle edge cases', () => {
    expect(stripEmpty({ a: ' ok ', b: '   ', c: '' })).toEqual({ a: ' ok ' });
    expect(errorMessage(new ApiRequestError('Conflict', 409))).toMatch(/otra pestaña/i);
    expect(errorMessage(new ApiRequestError('Unauth', 401))).toMatch(/credencial/i);
    expect(errorMessage(new Error('Boom'))).toBe('Boom');
    expect(errorMessage('raw')).toBe('raw');
    expect(relativeTime('2026-12-05T10:00:00.000Z').length).toBeGreaterThan(4);
  });
});

describe('CommsPage (component)', () => {
  test('loads workspace, switches tabs, selects template, copies text, and restores archived template', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    renderWithRouter(<CommsPage />);

    expect(
      await screen.findByRole('heading', { name: 'Mensajes de WhatsApp' })
    ).toBeInTheDocument();
    expect(screen.getAllByText('Promo semanal').length).toBeGreaterThanOrEqual(1);

    // Switch to respuesta tab
    await user.click(screen.getByRole('tab', { name: 'Responder a vecino' }));
    expect(screen.getByText('Respuesta horario')).toBeInTheDocument();

    // Switch back to mensaje tab and select Promo semanal
    await user.click(screen.getByRole('tab', { name: 'Mensaje nuevo' }));
    await user.click(screen.getByRole('button', { name: 'Usar' }));

    // Select destination, fill variables, and copy message
    const destSelect = screen.getByRole('combobox', { name: 'Destino' });
    await user.selectOptions(destSelect, 'dest-1');
    const productoInputs = screen.getAllByLabelText(/producto/i);
    await user.type(productoInputs[productoInputs.length - 1], 'Café Molido');
    const precioInput = screen.getByLabelText(/precio/i);
    await user.type(precioInput, '$3.500');

    await user.click(screen.getByRole('button', { name: /Copiar mensaje/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());

    // Restore archived template
    await user.click(screen.getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => expect(mockApi.saveComms).toHaveBeenCalled());
  });

  test('handles load error and recovers on Reintentar', async () => {
    const user = userEvent.setup();
    mockApi.getComms.mockRejectedValueOnce(new Error('Sin conexión'));
    renderWithRouter(<CommsPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(
      await screen.findByRole('heading', { name: 'Mensajes de WhatsApp' })
    ).toBeInTheDocument();
  });

  test('opens template editor for a new template and saves it', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CommsPage />);
    await screen.findByRole('heading', { name: 'Mensajes de WhatsApp' });

    await user.click(screen.getByRole('button', { name: '+ Nueva' }));
    const titleInput = screen.getByLabelText(/Título/i);
    await user.type(titleInput, 'Aviso de cierre');
    const bodyInput = screen.getByLabelText(/Texto — variables/i);
    await user.type(bodyInput, 'Hoy cerramos a las 20:00.');

    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.saveComms).toHaveBeenCalled());
    expect(await screen.findByRole('status')).toHaveTextContent('Plantilla guardada.');
  });

  test('persists a local repeat-guard hit without message text or extra PII', async () => {
    const user = userEvent.setup();
    const finalText = 'Hola Ana, atendemos hasta las 21:00.';
    const repeatedDoc = {
      ...structuredClone(baseCommsDoc),
      destinations: [
        {
          id: 'dest-2',
          kind: 'contacto',
          alias: 'María',
          name: 'Ana',
          phone: '56912345678',
        },
      ],
      activity: [
        {
          id: 'act-repeat',
          at: new Date().toISOString(),
          template_id: 'tpl-2',
          template_title: 'Respuesta horario',
          destination_id: 'dest-2',
          destination_alias: 'María',
          status: 'enviado_manual',
          text_hash: textHash(finalText),
        },
      ],
    };
    mockApi.getComms.mockResolvedValue(repeatedDoc);
    renderWithRouter(<CommsPage />);
    await screen.findByRole('heading', { name: 'Mensajes de WhatsApp' });

    await user.click(screen.getByRole('tab', { name: 'Responder a vecino' }));
    await user.click(screen.getByRole('button', { name: 'Usar' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Destino' }), 'dest-2');

    await waitFor(() => expect(mockApi.saveComms).toHaveBeenCalled());
    expect(mockApi.saveComms).toHaveBeenCalledTimes(1);
    const saved = mockApi.saveComms.mock.calls[0][0] as {
      activity: Array<Record<string, unknown>>;
    };
    const hit = saved.activity.find((entry) => entry.status === 'repeticion_bloqueada');
    expect(hit).toMatchObject({
      template_id: 'tpl-2',
      template_title: 'Respuesta horario',
      destination_id: 'dest-2',
      destination_alias: 'María',
      status: 'repeticion_bloqueada',
      text_hash: textHash(finalText),
    });
    expect(Object.keys(hit!).sort()).toEqual([
      'at',
      'destination_alias',
      'destination_id',
      'id',
      'status',
      'template_id',
      'template_title',
      'text_hash',
    ]);
    expect(JSON.stringify(hit)).not.toContain('atendemos hasta');
    expect(JSON.stringify(hit)).not.toContain('56912345678');
  });
});
