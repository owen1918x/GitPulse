# 本地服务与 Web 前端统一使用 TypeScript

预期每台设备只需统计少量仓库。优先选择 Node.js 和 TypeScript，使前后端能共享接口类型及开发工具。采用模块化单体和 SQLite，减少本地运行时需要管理的服务。

曾考虑使用 Go 简化可执行文件分发。选择 Node.js 后，需要将运行时随应用一起交付，并分别验证 Windows 和 macOS 上的系统集成。
