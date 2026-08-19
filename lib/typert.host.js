// dsh-ovk TYPERT Host manifest — register Remote methods with the
// DSH typert-loader so the api-gateway can route RPCs to this plugin.
import { z } from 'zod';

const _any$schema = z.any();

export const TYPERT = {
  package: 'dsh-ovk',
  face: 'host',
  schemas: [],
  model: {
    services: [{
      key: 'ovkRemote',
      exportName: 'OvkRemoteService',
      description: 'OVK Remote RPC host service',
      summary: 'OVK Remote RPC host service',
      tags: [],
      types: [],
      members: [
        { kind: 'method', name: 'describeSettings', signature: 'describeSettings(): Promise<any>', summary: 'Read OVK settings', tags: [] },
        { kind: 'method', name: 'updateSettings', signature: 'updateSettings(payload: any): Promise<any>', summary: 'Update OVK settings', tags: [] },
        { kind: 'method', name: 'checkLocal', signature: 'checkLocal(): Promise<any>', summary: 'Check local OVK install', tags: [] },
        { kind: 'method', name: 'testRemote', signature: 'testRemote(url: string): Promise<any>', summary: 'Test OVK remote connection', tags: [] },
        { kind: 'method', name: 'describeDshCredentials', signature: 'describeDshCredentials(): Promise<any>', summary: 'Describe DSH credentials', tags: [] },
        { kind: 'method', name: 'installOvk', signature: 'installOvk(): Promise<any>', summary: 'One-click install OVK', tags: [] },
        { kind: 'method', name: 'validateRootKey', signature: 'validateRootKey(rootKey: string): Promise<any>', summary: 'Verify admin root key (no persistence)', tags: [] },
        { kind: 'method', name: 'listMemoryBanks', signature: 'listMemoryBanks(rootKey: string): Promise<any>', summary: 'List OVK memory banks', tags: [] },
        { kind: 'method', name: 'createMemoryBank', signature: 'createMemoryBank(name: string, rootKey: string): Promise<any>', summary: 'Create a new memory bank', tags: [] },
        { kind: 'method', name: 'connectMemoryBank', signature: 'connectMemoryBank(accountName: string, rootKey: string): Promise<any>', summary: 'Connect to an existing memory bank', tags: [] },
        { kind: 'method', name: 'deleteMemoryBank', signature: 'deleteMemoryBank(accountName: string, rootKey: string): Promise<any>', summary: 'Delete a memory bank', tags: [] },
        { kind: 'method', name: 'disconnectMemoryBank', signature: 'disconnectMemoryBank(): Promise<any>', summary: 'Disconnect current memory bank', tags: [] },
        { kind: 'method', name: 'getMemoryBankStatus', signature: 'getMemoryBankStatus(): Promise<any>', summary: 'Get memory bank connection status', tags: [] },
        { kind: 'method', name: 'provisionAgentUser', signature: 'provisionAgentUser(params: { agentId: string, account?: string }, rootKey: string): Promise<any>', summary: 'Create isolated OVK user for an agent', tags: [] },
        { kind: 'method', name: 'showRootKey', signature: 'showRootKey(): Promise<any>', summary: 'Read OVK root key from config for display only', tags: [] },
        { kind: 'method', name: 'saveUserKey', signature: 'saveUserKey(apiKey: string): Promise<any>', summary: 'Save user key to ovk-user.conf', tags: [] },
        { kind: 'method', name: 'uninstallOvk', signature: 'uninstallOvk(): Promise<any>', summary: 'Uninstall OVK plugin config', tags: [] },
      ],
    }],
    types: [],
    events: [],
    objects: [],
  },
  invocations: [
    { id: 'dsh-ovk#ovk/describeSettings', service: 'ovkRemote', namespace: 'ovk', method: 'describeSettings', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'strict', typeSymbol: 'OvkSettingsResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/updateSettings', service: 'ovkRemote', namespace: 'ovk', method: 'updateSettings', invocation: { kind: 'direct' }, parameters: [{ name: 'payload', wire: 'payload', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkSettingsUpdate', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkSettingsUpdateResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/checkLocal', service: 'ovkRemote', namespace: 'ovk', method: 'checkLocal', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'strict', typeSymbol: 'OvkCheckLocalResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/testRemote', service: 'ovkRemote', namespace: 'ovk', method: 'testRemote', invocation: { kind: 'direct' }, parameters: [{ name: 'url', wire: 'url', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkTestRemoteUrl', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkTestRemoteResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/describeDshCredentials', service: 'ovkRemote', namespace: 'ovk', method: 'describeDshCredentials', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'strict', typeSymbol: 'OvkDshCredentials', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/installOvk', service: 'ovkRemote', namespace: 'ovk', method: 'installOvk', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'strict', typeSymbol: 'OvkInstallResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/validateRootKey', service: 'ovkRemote', namespace: 'ovk', method: 'validateRootKey', invocation: { kind: 'direct' }, parameters: [{ name: 'rootKey', wire: 'rootKey', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkRootKey', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkConnectResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/listMemoryBanks', service: 'ovkRemote', namespace: 'ovk', method: 'listMemoryBanks', invocation: { kind: 'direct' }, parameters: [{ name: 'rootKey', wire: 'rootKey', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkRootKey', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkMemoryBanksResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/createMemoryBank', service: 'ovkRemote', namespace: 'ovk', method: 'createMemoryBank', invocation: { kind: 'direct' }, parameters: [{ name: 'name', wire: 'name', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkBankName', schema: _any$schema } }, { name: 'rootKey', wire: 'rootKey', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkRootKey', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkCreateBankResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/connectMemoryBank', service: 'ovkRemote', namespace: 'ovk', method: 'connectMemoryBank', invocation: { kind: 'direct' }, parameters: [{ name: 'accountName', wire: 'accountName', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkAccountName', schema: _any$schema } }, { name: 'rootKey', wire: 'rootKey', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkRootKey', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkConnectBankResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/deleteMemoryBank', service: 'ovkRemote', namespace: 'ovk', method: 'deleteMemoryBank', invocation: { kind: 'direct' }, parameters: [{ name: 'accountName', wire: 'accountName', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkAccountName', schema: _any$schema } }, { name: 'rootKey', wire: 'rootKey', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkRootKey', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkDeleteBankResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/disconnectMemoryBank', service: 'ovkRemote', namespace: 'ovk', method: 'disconnectMemoryBank', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'strict', typeSymbol: 'OvkDisconnectResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/getMemoryBankStatus', service: 'ovkRemote', namespace: 'ovk', method: 'getMemoryBankStatus', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'strict', typeSymbol: 'OvkStatusResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/provisionAgentUser', service: 'ovkRemote', namespace: 'ovk', method: 'provisionAgentUser', invocation: { kind: 'direct' }, parameters: [{ name: 'params', wire: 'params', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkProvisionAgentUserParams', schema: _any$schema } }, { name: 'rootKey', wire: 'rootKey', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkRootKey', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkProvisionAgentUserResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/showRootKey', service: 'ovkRemote', namespace: 'ovk', method: 'showRootKey', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'strict', typeSymbol: 'OvkRootKeyResult', schema: _any$schema } },
    { id: 'dsh-ovk#ovk/saveUserKey', service: 'ovkRemote', namespace: 'ovk', method: 'saveUserKey', invocation: { kind: 'direct' }, parameters: [{ name: 'apiKey', wire: 'apiKey', source: 'json', codec: { mode: 'strict', typeSymbol: 'OvkApiKey', schema: _any$schema } }], result: { mode: 'strict', typeSymbol: 'OvkSaveUserKeyResult', schema: _any$schema } },
  ],
};