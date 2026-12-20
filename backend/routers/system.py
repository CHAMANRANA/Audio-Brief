import os

from fastapi import APIRouter

from schemas import DeviceInfo, DeviceList

router = APIRouter(prefix="/system", tags=["system"])


@router.get("/devices", response_model=DeviceList)
async def list_devices():
    devices: list[DeviceInfo] = []
    try:
        import torch

        if torch.cuda.is_available():
            for index in range(torch.cuda.device_count()):
                props = torch.cuda.get_device_properties(index)
                devices.append(
                    DeviceInfo(
                        id=f"cuda:{index}",
                        name=props.name,
                        type="cuda",
                        memory_gb=round(props.total_memory / (1024**3), 1),
                    )
                )
    except Exception:
        pass

    devices.append(
        DeviceInfo(
            id="cpu",
            name=f"CPU ({os.cpu_count() or 1} cores)",
            type="cpu",
            memory_gb=None,
        )
    )
    return DeviceList(devices=devices)
