// Read-only capability probe. Deliberately calls Windows' D3D12 loader, not the mesh-emulation proxy.
#include <windows.h>
#include <d3d12.h>
#include <dxgi1_6.h>
#include <wrl/client.h>
#include <cstdio>

using Microsoft::WRL::ComPtr;
extern "C" {
__declspec(dllexport) extern const UINT D3D12SDKVersion = 620;
__declspec(dllexport) extern const char* D3D12SDKPath = ".\\D3D12\\";
}

template <class T>
bool feature(ID3D12Device* d, D3D12_FEATURE f, T& out) {
    return SUCCEEDED(d->CheckFeatureSupport(f, &out, sizeof(out)));
}

int main() {
    HMODULE loader = LoadLibraryExW(L"d3d12.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!loader) { std::puts("System D3D12 loader not available"); return 2; }
    using Create = HRESULT(WINAPI*)(IUnknown*, D3D_FEATURE_LEVEL, REFIID, void**);
    auto create = reinterpret_cast<Create>(GetProcAddress(loader, "D3D12CreateDevice"));
    ComPtr<IDXGIFactory6> factory;
    ComPtr<IDXGIAdapter1> adapter;
    if (!create || FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&factory))) ||
        FAILED(factory->EnumAdapterByGpuPreference(0, DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,
                                                   IID_PPV_ARGS(&adapter)))) {
        std::puts("Could not select the high-performance DXGI adapter"); return 2;
    }
    DXGI_ADAPTER_DESC1 desc{};
    if (FAILED(adapter->GetDesc1(&desc)) || (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE)) {
        std::puts("No eligible hardware adapter"); return 2;
    }
    ComPtr<ID3D12Device> device;
    auto hr = create(adapter.Get(), D3D_FEATURE_LEVEL_11_0, IID_PPV_ARGS(&device));
    if (FAILED(hr)) { std::printf("D3D12CreateDevice=0x%08lX\n", static_cast<unsigned long>(hr)); return 2; }

    D3D12_FEATURE_DATA_D3D12_OPTIONS base{};
    D3D12_FEATURE_DATA_D3D12_OPTIONS1 waves{};
    D3D12_FEATURE_DATA_D3D12_OPTIONS7 mesh{};
    D3D12_FEATURE_DATA_D3D12_OPTIONS12 barriers{};
    D3D12_FEATURE_DATA_SHADER_MODEL sm{D3D_SHADER_MODEL_6_6};
    const bool baseKnown = feature(device.Get(), D3D12_FEATURE_D3D12_OPTIONS, base);
    const bool waveKnown = feature(device.Get(), D3D12_FEATURE_D3D12_OPTIONS1, waves);
    const bool meshKnown = feature(device.Get(), D3D12_FEATURE_D3D12_OPTIONS7, mesh);
    const bool barKnown = feature(device.Get(), D3D12_FEATURE_D3D12_OPTIONS12, barriers);
    const bool smKnown = feature(device.Get(), D3D12_FEATURE_SHADER_MODEL, sm);
    ComPtr<ID3D12Device10> device10;
    const bool device10OK = SUCCEEDED(device.As(&device10));
    ComPtr<ID3D12CommandAllocator> allocator;
    ComPtr<ID3D12GraphicsCommandList> initial;
    ComPtr<ID3D12GraphicsCommandList7> list7;
    const bool list7OK =
        SUCCEEDED(device->CreateCommandAllocator(D3D12_COMMAND_LIST_TYPE_DIRECT, IID_PPV_ARGS(&allocator))) &&
        SUCCEEDED(device->CreateCommandList(0, D3D12_COMMAND_LIST_TYPE_DIRECT, allocator.Get(), nullptr,
                                            IID_PPV_ARGS(&initial))) &&
        SUCCEEDED(initial->Close()) && SUCCEEDED(initial.As(&list7));
    const bool ready = desc.VendorId == 0x10de && baseKnown &&
        base.ResourceBindingTier >= D3D12_RESOURCE_BINDING_TIER_3 && waveKnown && waves.WaveOps &&
        waves.WaveLaneCountMin <= 32 && waves.WaveLaneCountMax >= 32 && smKnown &&
        sm.HighestShaderModel >= D3D_SHADER_MODEL_6_6 && barKnown && barriers.EnhancedBarriersSupported &&
        device10OK && list7OK;
    std::printf("DXGI adapter: %ls (PCI %04X:%04X, %.2f GiB)\n", desc.Description,
           desc.VendorId, desc.DeviceId, static_cast<double>(desc.DedicatedVideoMemory) / 1073741824.0);
    std::printf("SM>=6.6: %s; binding tier: %d; waves: %u-%u; native mesh tier: %d; "
           "enhanced barriers: %s; Device10: %s; CommandList7: %s\n",
           !smKnown ? "unknown" : sm.HighestShaderModel >= D3D_SHADER_MODEL_6_6 ? "yes" : "no",
           baseKnown ? static_cast<int>(base.ResourceBindingTier) : -1,
           waveKnown ? waves.WaveLaneCountMin : 0, waveKnown ? waves.WaveLaneCountMax : 0,
           meshKnown ? static_cast<int>(mesh.MeshShaderTier) : -1,
           !barKnown ? "unknown" : barriers.EnhancedBarriersSupported ? "yes" : "no",
           device10OK ? "yes" : "no", list7OK ? "yes" : "no");
    // Native mesh is not a requirement: the separately pinned core has a mesh emulation path.
    return ready ? 0 : 3;
}
