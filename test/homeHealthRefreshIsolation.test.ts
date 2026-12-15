jest.mock('../src/services/apiClient',()=>({
  ApiClientError:class ApiClientError extends Error{
    code:string;status?:number;
    constructor(code:string,message:string,status?:number){super(message);this.code=code;this.status=status;}
  },
  apiFetch:jest.fn(),apiBaseUrl:'https://example.test'
}));
jest.mock('@react-native-async-storage/async-storage',()=>({getItem:jest.fn(),setItem:jest.fn(),removeItem:jest.fn(),multiGet:jest.fn(),multiSet:jest.fn()}));
jest.mock('expo-secure-store',()=>({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY:'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync:jest.fn(),setItemAsync:jest.fn(),deleteItemAsync:jest.fn()
}),{virtual:true});
jest.mock('@react-native-community/netinfo',()=>({addEventListener:jest.fn(()=>()=>{}),fetch:jest.fn()}));
jest.mock('expo-background-task',()=>({registerTaskAsync:jest.fn(),unregisterTaskAsync:jest.fn(),BackgroundTaskResult:{Success:'Success',Failed:'Failed'}}),{virtual:true});
jest.mock('expo-task-manager',()=>({defineTask:jest.fn(),isTaskDefined:jest.fn(()=>false),isTaskRegisteredAsync:jest.fn()}),{virtual:true});

import {ApiClientError} from '../src/services/apiClient';
import {canPublishHealthSyncResult, hasIncompleteAuthoritativeRecalculation, refreshHomeHealthResponses} from '../src/services/canonicalHealthSyncCoordinator';
import {HealthSyncPostUploadRefreshError} from '../src/services/healthSyncManager';

const candidate=(score=81)=>({days:[{activity:{score}}]}) as any;
const canonical={scores:{activity:{score:null,status:'METHODOLOGY_PENDING'}}} as any;
const requests=(overrides:Record<string,()=>Promise<unknown>>={})=>({
  syncStatus:async()=>({fiteatsyClientId:'client'} as any),
  latestObservations:async()=>({items:[]} as any),
  syncActivity:async()=>({items:[]} as any),
  canonicalIntelligence:async()=>canonical,
  starOrb:async()=>candidate(),
  ...overrides
}) as any;
const handlers=()=>({
  syncStatus:jest.fn(),latestObservations:jest.fn(),syncActivity:jest.fn(),canonicalIntelligence:jest.fn(),starOrb:jest.fn()
});

test('all Home refresh responses update their independent state consumers',async()=>{
  const next=handlers();
  await refreshHomeHealthResponses(requests(),next);
  Object.values(next).forEach(handler=>expect(handler).toHaveBeenCalledTimes(1));
  expect(next.starOrb).toHaveBeenCalledWith(candidate());
});

test('an unrelated request failure cannot discard a successful 81 Star Orb response',async()=>{
  const next=handlers();
  const warn=jest.spyOn(console,'warn').mockImplementation(()=>undefined);
  await refreshHomeHealthResponses(requests({syncActivity:async()=>{throw new ApiClientError('SERVER_ERROR','failed',503);}}),next);
  expect(next.syncActivity).not.toHaveBeenCalled();
  expect(next.starOrb).toHaveBeenCalledWith(candidate(81));
  expect(warn).toHaveBeenCalledWith(expect.any(String),expect.objectContaining({endpoint:'syncActivity',status:503,errorCategory:'SERVER_ERROR',starOrbSucceeded:true}));
  warn.mockRestore();
});

test('a Star Orb failure is recorded while successful unrelated state is preserved',async()=>{
  const next=handlers();
  const warn=jest.spyOn(console,'warn').mockImplementation(()=>undefined);
  await refreshHomeHealthResponses(requests({starOrb:async()=>{throw new ApiClientError('CONFLICT','unavailable',409);}}),next);
  expect(next.starOrb).not.toHaveBeenCalled();
  expect(next.syncStatus).toHaveBeenCalledTimes(1);
  expect(next.canonicalIntelligence).toHaveBeenCalledWith(canonical);
  expect(warn).toHaveBeenCalledWith(expect.any(String),expect.objectContaining({endpoint:'starOrb',status:409,errorCategory:'CONFLICT',starOrbSucceeded:false}));
  warn.mockRestore();
});

test('a later Star Orb response updates as soon as it resolves, independent of completion order',async()=>{
  let resolveStarOrb!:(value:any)=>void;
  const lateStarOrb=new Promise<any>(resolve=>{resolveStarOrb=resolve;});
  const next=handlers();
  const refresh=refreshHomeHealthResponses(requests({starOrb:()=>lateStarOrb}),next);
  await Promise.resolve();
  expect(next.syncStatus).toHaveBeenCalledTimes(1);
  expect(next.starOrb).not.toHaveBeenCalled();
  resolveStarOrb(candidate(81));
  await refresh;
  expect(next.starOrb).toHaveBeenCalledWith(candidate(81));
});

test('post-upload recovery path explicitly refreshes the independent Star Orb projection',()=>{
  const source=require('fs').readFileSync(require('path').join(process.cwd(),'src/services/canonicalHealthSyncCoordinator.ts'),'utf8');
  expect(source).toContain('if (error instanceof HealthSyncPostUploadRefreshError) {');
  expect(source).toContain('void refreshRemoteSnapshot();');
});

test('concurrent Home refreshes apply callbacks only from the latest generation',()=>{
  const source=require('fs').readFileSync(require('path').join(process.cwd(),'src/services/canonicalHealthSyncCoordinator.ts'),'utf8');
  expect(source).toContain('const generation = ++remoteRefreshGeneration.current;');
  expect(source).toContain('generation === remoteRefreshGeneration.current');
  expect(source).toContain('if (!appliesToCurrentGeneration()) return;');
});

test('a nutrition Star Orb refresh cannot invalidate pending full health refresh responses',()=>{
  const source=require('fs').readFileSync(require('path').join(process.cwd(),'src/services/canonicalHealthSyncCoordinator.ts'),'utf8');
  const starOrbRefresh=source.slice(source.indexOf('const refreshStarOrbSnapshot'),source.indexOf('const refreshRemoteSnapshot'));
  const fullHealthRefresh=source.slice(source.indexOf('const refreshRemoteSnapshot'),source.indexOf('const syncLocalMetrics = useCallback'));
  expect(starOrbRefresh).toContain('const generation = ++starOrbRefreshGeneration.current;');
  expect(starOrbRefresh).toContain('generation !== starOrbRefreshGeneration.current');
  expect(starOrbRefresh).not.toContain('remoteRefreshGeneration.current');
  expect(fullHealthRefresh).toContain('const generation = ++remoteRefreshGeneration.current;');
});

test('older full and nutrition Star Orb responses cannot overwrite the newer request',()=>{
  const source=require('fs').readFileSync(require('path').join(process.cwd(),'src/services/canonicalHealthSyncCoordinator.ts'),'utf8');
  const starOrbRefresh=source.slice(source.indexOf('const refreshStarOrbSnapshot'),source.indexOf('const refreshRemoteSnapshot'));
  const fullHealthRefresh=source.slice(source.indexOf('const refreshRemoteSnapshot'),source.indexOf('const syncLocalMetrics = useCallback'));
  expect(starOrbRefresh).toContain('generation !== starOrbRefreshGeneration.current');
  expect(fullHealthRefresh).toContain('const starOrbGeneration = ++starOrbRefreshGeneration.current;');
  expect(fullHealthRefresh).toContain('starOrbGeneration === starOrbRefreshGeneration.current');
});

test('account hydration restarts the authoritative refresh after invalidating the prior generation',()=>{
  const source=require('fs').readFileSync(require('path').join(process.cwd(),'src/services/canonicalHealthSyncCoordinator.ts'),'utf8');
  const accountTransition=source.slice(source.indexOf('remoteRefreshGeneration.current += 1;'),source.indexOf('if (!localHydrated || !localScope) return;'));
  expect(accountTransition).toContain('setLocalHydrated(true);');
  expect(accountTransition.match(/void refreshRemoteSnapshot\(\);/g)).toHaveLength(2);
  expect(accountTransition.indexOf('remoteRefreshGeneration.current += 1;')).toBeLessThan(accountTransition.indexOf('void refreshRemoteSnapshot();'));
});

test('account change, logout, and unmount prevent obsolete Star Orb publication',()=>{
  const source=require('fs').readFileSync(require('path').join(process.cwd(),'src/services/canonicalHealthSyncCoordinator.ts'),'utf8');
  const accountTransition=source.slice(source.indexOf('remoteRefreshGeneration.current += 1;'),source.indexOf('if (!localHydrated || !localScope) return;'));
  const starOrbRefresh=source.slice(source.indexOf('const refreshStarOrbSnapshot'),source.indexOf('const refreshRemoteSnapshot'));
  expect(accountTransition.indexOf('starOrbRefreshGeneration.current += 1;')).toBeLessThan(accountTransition.indexOf('void refreshRemoteSnapshot();'));
  expect(accountTransition).toContain('if (!bootstrapped || !localScope) return;');
  expect(starOrbRefresh).toContain('if (!mounted.current || generation !== starOrbRefreshGeneration.current) return;');
  expect(starOrbRefresh).toContain("console.warn('[HomeHealthRefresh] request failed; preserving last valid endpoint state'");
  expect(starOrbRefresh).not.toContain('setCandidateIntelligence');
});

test('account-scoped local sync completion rejects a late result after account change or logout',()=>{
  const accountAScope='account:client-a:apple-health';
  expect(canPublishHealthSyncResult({
    requestScope:accountAScope,currentScope:accountAScope,requestGeneration:4,currentGeneration:4
  })).toBe(true);
  expect(canPublishHealthSyncResult({
    requestScope:accountAScope,currentScope:'account:client-b:apple-health',requestGeneration:4,currentGeneration:5
  })).toBe(false);
  expect(canPublishHealthSyncResult({
    requestScope:accountAScope,currentScope:null,requestGeneration:4,currentGeneration:5
  })).toBe(false);
});

test('an incomplete authoritative recalculation remains an error instead of a completed sync',()=>{
  const payload={provider:'Apple Health',observations:[],presentationObservations:[],anchors:{},metrics:{},dataQuality:{confidence:1,isEstimated:false,warnings:[],connectedMetrics:{}}} as any;
  const incomplete=new HealthSyncPostUploadRefreshError(payload,[],false);
  const projectionRefresh=new HealthSyncPostUploadRefreshError(payload,[],true);
  expect(hasIncompleteAuthoritativeRecalculation(incomplete)).toBe(true);
  expect(hasIncompleteAuthoritativeRecalculation(projectionRefresh)).toBe(false);
});
