// dsh-cleaner browser half: the Settings page and its navigation icon.
//
// Loaded by dsh-client-modules from the package's ./client export and run
// through the shell's lazy module table. All mutations go through the
// owner-authenticated /plugins/dsh-cleaner routes.
((scriptWindow) => {
  scriptWindow.__ModuleLoader__.load({
    id: 'dsh-cleaner',
    factory(require) {
      const React = require('react')
      const h = React.createElement
      const { useEffect, useRef, useState } = React

      const NS = 'dshCleaner'
      const BASE = '/plugins/dsh-cleaner'

      const zh = {
        navLabel: '清理',
        pageTitle: '归档清理',
        pageSubtitle: '在用户和助手消息沉寂一段时间后，永久删除已归档对话。',
        retentionLabel: '闲置后删除',
        retentionHelp: '以最后一条用户或助手消息计时；没有消息的会话以创建时间计时。',
        retentionUnit: '天',
        presetsLabel: '保留期预设',
        presetDays: '将保留期设为 {count} 天',
        automaticLabel: '自动清理',
        automaticHelpOn: '在 DSH 运行期间，每次启动和每小时检查一次；已归档的过期对话会直接删除，不再询问确认。',
        automaticHelpOff: '已关闭。启用后会立即检查并直接删除已归档的过期对话，不再询问确认。',
        save: '保存设置',
        saving: '正在保存…',
        saved: '已保存。',
        retentionInvalid: '保留天数必须是 1 到 3650 之间的整数。',
        settingsIssue: '此前的设置无法读取，当前使用安全的默认值（自动清理关闭，30 天）。保存即可覆盖。',
        statsArchived: '已归档对话',
        statsExpired: '已归档过期',
        statsExpiredTargets: '待删除会话',
        statsPaused: '自动清理已关闭',
        statsNextCheck: '下次检查',
        statsNone: '—',
        overviewTitle: '概览',
        previewTitle: '已归档的过期对话',
        previewEmpty: '没有超过保留期的已归档对话。',
        previewUnavailable: '无法读取的已归档对话：{count}。将被跳过。',
        previewMore: '显示前 {shown} 个，共 {total} 个。删除数量按总数计算。',
        previewLoading: '正在加载预览…',
        previewSubagents: '子代理：{count}',
        previewSessions: '会话：{count}',
        previewSize: '日志大小：{size}',
        activityLabel: '最后消息：{date}',
        workspaceLabel: '工作区：{name}',
        untitled: '未命名对话',
        purgeExpired: '立即清理过期对话',
        purgeAll: '立即清理全部已归档对话',
        runningTitle: '清理进行中',
        runningPlanning: '正在检查已归档对话…',
        runningProgress: '已处理：{processed} / {total}',
        runningResult: '已删除：{deleted}。失败：{failed}。',
        historyTitle: '运行记录',
        historyErrors: '错误',
        historyAttachmentReadFailures: '无法读取的子代理日志：{count}',
        historyEmpty: '还没有清理记录。',
        automaticCheckFailed: '上次自动检查失败：{reason}',
        triggerManual: '手动',
        triggerAutomatic: '自动',
        triggerStartup: '自动（启动）',
        triggerEnabled: '自动（刚启用）',
        scopeExpired: '过期对话',
        scopeAll: '全部已归档',
        historySummary: '已删除对话：{roots}。已删除会话：{sessions}。',
        historyFailed: '失败目标：{count}',
        historyAttachments: '已删除附件：{count}',
        historyPending: '待处理清理步骤：{count}',
        historySkipped: '已跳过根对话：{count}',
        historyBytes: '已删除日志：{size}',
        errorSessionDeleteFailed: '无法删除会话文件',
        errorSessionIdentityChanged: '会话在删除前发生了变化',
        errorSessionUnavailable: '无法读取会话日志',
        errorSessionLocationUnsafe: '会话位置不安全',
        errorSessionPersistenceUnavailable: '会话存储不可用',
        errorMetadataCleanupFailed: '元数据清理失败',
        errorSessionLiveUnsupported: '无法分离活动会话',
        errorAttachmentRootUnavailable: '附件存储不可用',
        errorAttachmentDeleteFailed: '无法删除附件',
        errorAttachmentCleanupFailed: '附件清理失败',
        errorRunFailed: '清理失败',
        errorProjectionCacheUnavailable: '投影缓存不可用',
        errorPendingWriteFailed: '无法保存待处理工作',
        errorUnknown: '错误（{code}）',
        dialogExpiredTitle: '永久删除已归档的过期对话？',
        dialogAllTitle: '永久删除全部已归档对话？',
        dialogExpiredBody: '将永久删除所选的已归档对话及其会话（包括子代理）。已归档对话：{roots}。会话：{targets}。',
        dialogAllBody: '将永久删除所有已归档对话及其会话（包括子代理），并忽略保留期。已归档对话：{roots}。会话：{targets}。',
        dialogUnavailable: '无法读取的已归档对话：{count}。将被跳过。',
        dialogCannotUndo: '此操作无法撤销。会话文件和仅由这些会话引用的附件对象会被删除。',
        dialogAllAck: '我明白这会删除全部已归档对话，而不仅是过期的对话。',
        dialogPendingTitle: '完成待处理的清理？',
        dialogListTitle: '将删除的对话',
        dialogMore: '剩余对话：{count}。',
        dialogPending: '将先重试待处理工作。元数据步骤：{cleanup}。候选附件：{attachments}；未引用的附件可能会被删除。',
        dialogPendingOnlyBody: '未选择已归档对话。本次运行只会重试待处理的清理，并可能删除未被引用的附件对象。',
        confirmPending: '完成待处理的清理',
        cancel: '取消',
        confirmExpired: '删除过期对话',
        confirmAll: '删除全部已归档对话',
        starting: '正在开始…',
        planChanged: '选择已变化。请查看新的预览后再确认。',
        busyError: '已有清理任务正在运行。',
        unsupportedError: '此会话存储不支持按会话删除文件，删除已禁用。',
        settingsInvalid: '设置值无效。',
        requestFailed: '请求失败（{code}）。',
        genericError: '清理请求失败。',
        capabilityUnsupported: '此会话存储不支持按会话文件删除，删除功能已禁用。',
        capabilityUnsafe: '会话位置清单不安全，不会删除任何文件。',
        detailsTitle: '删除范围与保留内容',
        detailsDeleted: '删除会话目录、当前投影缓存记录、工作区和归档条目，以及仅由这些会话引用的附件对象。所有深度的子代理都会包含；普通分叉独立保留，除非它们自身已归档并过期。',
        detailsPreserved: '保留项目文件、Git 工作树、共享附件、导出的备份、修复备份、请求图片缓存以及其他插件的数据。卡片、日程和归档标签中的引用不会被修改，指向已清除对话的引用可能显示为缺失。',
        detailsAutomation: '自动清理在启动时和每小时运行一次，只会在 DSH 打开时运行。附件清理会等待没有活跃代理时执行，未引用的附件还需经过短暂的安全延迟才会删除，并可能推迟到之后的检查。',
        settingsNote: '自动清理运行时修改设置只影响之后的检查。',
        pending: '待处理清理：元数据步骤 {cleanup}；附件 {attachments}。',
        loading: '正在加载清理设置…',
        loadError: '无法加载清理设置。',
        retry: '重试',
        close: '关闭',
        dialogWarning: '已归档对话及其子代理将被永久删除。',
        autoTitle: '保留策略',
        retentionDaysLabel: '保留天数',
        saveHelp: '保留期从最后一次用户或助手消息开始计算。',
        unsavedHint: '有未保存的更改。保存后才会应用；预览和概览使用已保存的策略。',
        purgeHelp: '手动清理已归档对话前会先显示将删除的数量并请求确认。',
        statAllTargets: '已归档会话',
        statUnavailable: '无法读取',
      }

      const en = {
        navLabel: 'Cleaner',
        pageTitle: 'Archived cleanup',
        pageSubtitle: 'Permanently delete archived conversations after a period without user or assistant messages.',
        retentionLabel: 'Delete after inactivity',
        retentionHelp: 'Counted from the last user or assistant message. Conversations without messages use their creation time.',
        retentionUnit: 'days',
        presetsLabel: 'Retention presets',
        presetDays: 'Set retention to {count} days',
        automaticLabel: 'Automatic cleanup',
        automaticHelpOn: 'Checks at startup and every hour while DSH is running. Expired archived conversations are deleted without asking for confirmation.',
        automaticHelpOff: 'Off. When enabled, the first check runs immediately and deletes expired archived conversations without asking for confirmation.',
        save: 'Save settings',
        saving: 'Saving…',
        saved: 'Saved.',
        retentionInvalid: 'Retention must be a whole number of days between 1 and 3650.',
        settingsIssue: 'The previous settings could not be read. Safe defaults are in use (automatic cleanup off, 30 days). Save to replace the file.',
        statsArchived: 'Archived conversations',
        statsExpired: 'Expired archived',
        statsExpiredTargets: 'Sessions to delete',
        statsPaused: 'Automatic cleanup is off',
        statsNextCheck: 'Next check',
        statsNone: '—',
        overviewTitle: 'Overview',
        previewTitle: 'Expired archived conversations',
        previewEmpty: 'No archived conversation is past the retention period.',
        previewUnavailable: 'Unreadable archived conversations: {count}. They will be skipped.',
        previewMore: 'Showing the first {shown} of {total}. Deletion counts use the total.',
        previewLoading: 'Loading preview…',
        previewSubagents: 'Subagents: {count}',
        previewSessions: 'Sessions: {count}',
        previewSize: 'Log size: {size}',
        activityLabel: 'Last message: {date}',
        workspaceLabel: 'Workspace: {name}',
        untitled: 'Untitled conversation',
        purgeExpired: 'Purge expired now',
        purgeAll: 'Purge all archived now',
        runningTitle: 'Cleanup in progress',
        runningPlanning: 'Inspecting archived conversations…',
        runningProgress: 'Processed: {processed} / {total}',
        runningResult: 'Deleted: {deleted}. Failed: {failed}.',
        historyTitle: 'Run history',
        historyErrors: 'Errors',
        historyAttachmentReadFailures: 'Unreadable subagent logs: {count}',
        historyEmpty: 'No cleanup runs yet.',
        automaticCheckFailed: 'The last automatic check failed: {reason}',
        triggerManual: 'Manual',
        triggerAutomatic: 'Automatic',
        triggerStartup: 'Automatic (startup)',
        triggerEnabled: 'Automatic (just enabled)',
        scopeExpired: 'Expired conversations',
        scopeAll: 'All archived',
        historySummary: 'Conversations deleted: {roots}. Sessions deleted: {sessions}.',
        historyFailed: 'Failed targets: {count}',
        historyAttachments: 'Attachments deleted: {count}',
        historyPending: 'Pending cleanup steps: {count}',
        historySkipped: 'Skipped roots: {count}',
        historyBytes: 'Logs deleted: {size}',
        errorSessionDeleteFailed: 'Session files could not be removed',
        errorSessionIdentityChanged: 'Session changed before deletion',
        errorSessionUnavailable: 'Session log could not be read',
        errorSessionLocationUnsafe: 'Session location was unsafe',
        errorSessionPersistenceUnavailable: 'Session storage was unavailable',
        errorMetadataCleanupFailed: 'Metadata cleanup failed',
        errorSessionLiveUnsupported: 'A live session could not be detached',
        errorAttachmentRootUnavailable: 'Attachment storage was unavailable',
        errorAttachmentDeleteFailed: 'An attachment could not be removed',
        errorAttachmentCleanupFailed: 'Attachment cleanup failed',
        errorRunFailed: 'Cleanup failed',
        errorProjectionCacheUnavailable: 'Projection cache was unavailable',
        errorPendingWriteFailed: 'Pending work could not be saved',
        errorUnknown: 'Error ({code})',
        dialogExpiredTitle: 'Permanently delete expired archived conversations?',
        dialogAllTitle: 'Permanently delete all archived conversations?',
        dialogExpiredBody: 'This permanently deletes the selected archived conversations and their sessions, including subagents. Archived conversations: {roots}. Sessions: {targets}.',
        dialogAllBody: 'This permanently deletes all archived conversations and their sessions, including subagents, and ignores the retention period. Archived conversations: {roots}. Sessions: {targets}.',
        dialogUnavailable: 'Unreadable archived conversations: {count}. They will be skipped.',
        dialogCannotUndo: 'This cannot be undone. Session files and attachment objects referenced only by these sessions are removed.',
        dialogAllAck: 'I understand this deletes all archived conversations, not only expired ones.',
        dialogPendingTitle: 'Finish pending cleanup?',
        dialogListTitle: 'Conversations to delete',
        dialogMore: 'Remaining conversations: {count}.',
        dialogPending: 'Pending work will be retried first. Metadata steps: {cleanup}. Attachment candidates: {attachments}; unreferenced attachments may be removed.',
        dialogPendingOnlyBody: 'No archived conversations are selected. This run only retries pending cleanup and may remove unreferenced attachment objects.',
        confirmPending: 'Finish pending cleanup',
        cancel: 'Cancel',
        confirmExpired: 'Delete expired conversations',
        confirmAll: 'Delete all archived conversations',
        starting: 'Starting…',
        planChanged: 'The selection changed. Review the new preview and confirm again.',
        busyError: 'Another cleanup run is already in progress.',
        unsupportedError: 'This session store does not support per-session file deletion; deletion is disabled.',
        settingsInvalid: 'The settings value is invalid.',
        requestFailed: 'The request failed ({code}).',
        genericError: 'The cleanup request failed.',
        capabilityUnsupported: 'This session store does not expose per-session files, so deletion is disabled.',
        capabilityUnsafe: 'The session-location inventory is not safe to delete from; no files will be removed.',
        detailsTitle: 'What is deleted and what is kept',
        detailsDeleted: 'Deletes the session directory, current projection-cache records, workspace and archive entries, and attachment objects referenced only by these sessions. Subagents are included at every depth; ordinary forks stay independent unless they are archived and expired themselves.',
        detailsPreserved: 'Preserves project files, Git worktrees, shared attachments, exported backups, repair backups, request-image caches, and other plugins’ records. References in cards, schedules, and archive tags are not edited, so references to purged conversations can show as missing.',
        detailsAutomation: 'Automatic cleanup runs at startup and every hour while DSH is open. Attachment cleanup waits until no agent is active, and an unreferenced attachment must pass a short safety delay before removal; it may run on a later check.',
        settingsNote: 'Changing settings while a cleanup runs only affects later checks.',
        pending: 'Pending cleanup: metadata steps {cleanup}; attachments {attachments}.',
        loading: 'Loading cleanup settings…',
        loadError: 'Could not load cleanup settings.',
        retry: 'Retry',
        close: 'Close',
        dialogWarning: 'The archived conversations and their subagents will be permanently deleted.',
        autoTitle: 'Retention policy',
        retentionDaysLabel: 'Retention days',
        saveHelp: 'Retention counts from the last user or assistant message.',
        unsavedHint: 'Unsaved changes. Save to apply; the preview and overview use the saved policy.',
        purgeHelp: 'Manual cleanup of archived conversations shows what will be deleted and asks for confirmation.',
        statAllTargets: 'Archived sessions',
        statUnavailable: 'Unreadable',
      }

      const pt = {
        navLabel: 'Cleaner',
        pageTitle: 'Limpeza de arquivadas',
        pageSubtitle: 'Exclui permanentemente conversas arquivadas após um período sem mensagens do usuário ou do assistente.',
        retentionLabel: 'Excluir após inatividade',
        retentionHelp: 'Contado a partir da última mensagem do usuário ou do assistente. Conversas sem mensagens usam a data de criação.',
        retentionUnit: 'dias',
        presetsLabel: 'Predefinições de retenção',
        presetDays: 'Definir retenção para {count} dias',
        automaticLabel: 'Limpeza automática',
        automaticHelpOn: 'Verifica na inicialização e a cada hora enquanto o DSH estiver aberto. Conversas arquivadas expiradas são excluídas sem pedir confirmação.',
        automaticHelpOff: 'Desligada. Ao ligar, a primeira verificação roda imediatamente e exclui conversas arquivadas expiradas sem pedir confirmação.',
        save: 'Salvar configurações',
        saving: 'Salvando…',
        saved: 'Salvo.',
        retentionInvalid: 'A retenção deve ser um número inteiro de dias entre 1 e 3650.',
        settingsIssue: 'As configurações anteriores não puderam ser lidas. Os padrões seguros estão em uso (limpeza automática desligada, 30 dias). Salve para substituir o arquivo.',
        statsArchived: 'Conversas arquivadas',
        statsExpired: 'Arquivadas expiradas',
        statsExpiredTargets: 'Sessões para excluir',
        statsPaused: 'Limpeza automática desligada',
        statsNextCheck: 'Próxima verificação',
        statsNone: '—',
        overviewTitle: 'Resumo',
        previewTitle: 'Conversas arquivadas expiradas',
        previewEmpty: 'Nenhuma conversa arquivada passou do período de retenção.',
        previewUnavailable: 'Conversas arquivadas ilegíveis: {count}. Elas serão ignoradas.',
        previewMore: 'Mostrando as primeiras {shown} de {total}. A contagem da exclusão usa o total.',
        previewLoading: 'Carregando prévia…',
        previewSubagents: 'Subagentes: {count}',
        previewSessions: 'Sessões: {count}',
        previewSize: 'Tamanho dos logs: {size}',
        activityLabel: 'Última mensagem: {date}',
        workspaceLabel: 'Workspace: {name}',
        untitled: 'Conversa sem título',
        purgeExpired: 'Purgar expiradas agora',
        purgeAll: 'Purgar todas as arquivadas agora',
        runningTitle: 'Limpeza em andamento',
        runningPlanning: 'Inspecionando conversas arquivadas…',
        runningProgress: 'Processadas: {processed} / {total}',
        runningResult: 'Excluídas: {deleted}. Falharam: {failed}.',
        historyTitle: 'Histórico de execuções',
        historyErrors: 'Erros',
        historyAttachmentReadFailures: 'Logs de subagentes ilegíveis: {count}',
        historyEmpty: 'Nenhuma limpeza executada ainda.',
        automaticCheckFailed: 'A última verificação automática falhou: {reason}',
        triggerManual: 'Manual',
        triggerAutomatic: 'Automática',
        triggerStartup: 'Automática (inicialização)',
        triggerEnabled: 'Automática (recém-ligada)',
        scopeExpired: 'Conversas expiradas',
        scopeAll: 'Todas as arquivadas',
        historySummary: 'Conversas excluídas: {roots}. Sessões excluídas: {sessions}.',
        historyFailed: 'Alvos com falha: {count}',
        historyAttachments: 'Anexos excluídos: {count}',
        historyPending: 'Etapas de limpeza pendentes: {count}',
        historySkipped: 'Raízes ignoradas: {count}',
        historyBytes: 'Logs excluídos: {size}',
        errorSessionDeleteFailed: 'Não foi possível remover os arquivos da sessão',
        errorSessionIdentityChanged: 'A sessão mudou antes da exclusão',
        errorSessionUnavailable: 'Não foi possível ler o log da sessão',
        errorSessionLocationUnsafe: 'O local da sessão não era seguro',
        errorSessionPersistenceUnavailable: 'O armazenamento de sessões estava indisponível',
        errorMetadataCleanupFailed: 'A limpeza de metadados falhou',
        errorSessionLiveUnsupported: 'Não foi possível desanexar uma sessão ativa',
        errorAttachmentRootUnavailable: 'O armazenamento de anexos estava indisponível',
        errorAttachmentDeleteFailed: 'Não foi possível remover um anexo',
        errorAttachmentCleanupFailed: 'A limpeza de anexos falhou',
        errorRunFailed: 'A limpeza falhou',
        errorProjectionCacheUnavailable: 'O cache de projeções estava indisponível',
        errorPendingWriteFailed: 'Não foi possível salvar o trabalho pendente',
        errorUnknown: 'Erro ({code})',
        dialogExpiredTitle: 'Excluir permanentemente as conversas arquivadas expiradas?',
        dialogAllTitle: 'Excluir permanentemente todas as conversas arquivadas?',
        dialogExpiredBody: 'Isso exclui permanentemente as conversas arquivadas selecionadas e suas sessões, incluindo subagentes. Conversas arquivadas: {roots}. Sessões: {targets}.',
        dialogAllBody: 'Isso exclui permanentemente todas as conversas arquivadas e suas sessões, incluindo subagentes, e ignora o período de retenção. Conversas arquivadas: {roots}. Sessões: {targets}.',
        dialogUnavailable: 'Conversas arquivadas ilegíveis: {count}. Elas serão ignoradas.',
        dialogCannotUndo: 'Isto não pode ser desfeito. Arquivos das sessões e anexos referenciados apenas por elas são removidos.',
        dialogAllAck: 'Entendo que isso exclui todas as conversas arquivadas, não apenas as expiradas.',
        dialogPendingTitle: 'Concluir limpeza pendente?',
        dialogListTitle: 'Conversas que serão excluídas',
        dialogMore: 'Conversas restantes: {count}.',
        dialogPending: 'O trabalho pendente será tentado primeiro. Etapas de metadados: {cleanup}. Anexos candidatos: {attachments}; anexos sem referências podem ser removidos.',
        dialogPendingOnlyBody: 'Nenhuma conversa arquivada está selecionada. Esta execução apenas tenta novamente a limpeza pendente e pode remover objetos de anexos sem referências.',
        confirmPending: 'Concluir limpeza pendente',
        cancel: 'Cancelar',
        confirmExpired: 'Excluir conversas expiradas',
        confirmAll: 'Excluir todas as arquivadas',
        starting: 'Iniciando…',
        planChanged: 'A seleção mudou. Revise a nova prévia e confirme de novo.',
        busyError: 'Já existe uma limpeza em andamento.',
        unsupportedError: 'Este armazenamento de sessões não permite exclusão por arquivo; a exclusão está desativada.',
        settingsInvalid: 'O valor das configurações é inválido.',
        requestFailed: 'A requisição falhou ({code}).',
        genericError: 'A requisição de limpeza falhou.',
        capabilityUnsupported: 'Este armazenamento de sessões não expõe arquivos por sessão, então a exclusão está desativada.',
        capabilityUnsafe: 'O inventário de locais de sessão não é seguro para exclusão; nenhum arquivo será removido.',
        detailsTitle: 'O que é excluído e o que é preservado',
        detailsDeleted: 'Exclui o diretório da sessão, os registros atuais do cache de projeções, as entradas de workspace e do arquivo e os anexos referenciados apenas por essas sessões. Subagentes entram em qualquer profundidade; forks comuns ficam independentes, a menos que também estejam arquivados e expirados.',
        detailsPreserved: 'Preserva arquivos de projeto, worktrees Git, anexos compartilhados, backups exportados, backups de reparação, caches de imagens de requisição e dados de outros plugins. Referências em cards, agendamentos e etiquetas do arquivo não são editadas, então referências a conversas purgadas podem aparecer como ausentes.',
        detailsAutomation: 'A limpeza automática roda na inicialização e a cada hora enquanto o DSH estiver aberto. A limpeza de anexos espera até não haver agente ativo, e um anexo sem referências precisa passar por uma pequena carência de segurança antes de ser removido; ela pode ser adiada para uma verificação posterior.',
        settingsNote: 'Alterar as configurações durante uma limpeza só afeta as verificações seguintes.',
        pending: 'Limpeza pendente: etapas de metadados {cleanup}; anexos {attachments}.',
        loading: 'Carregando configurações de limpeza…',
        loadError: 'Não foi possível carregar as configurações de limpeza.',
        retry: 'Tentar novamente',
        close: 'Fechar',
        dialogWarning: 'As conversas arquivadas e seus subagentes serão excluídos permanentemente.',
        autoTitle: 'Política de retenção',
        retentionDaysLabel: 'Dias de retenção',
        saveHelp: 'A retenção conta a partir da última mensagem do usuário ou do assistente.',
        unsavedHint: 'Há alterações não salvas. Salve para aplicar; a prévia e o resumo usam a política salva.',
        purgeHelp: 'A limpeza manual de conversas arquivadas mostra o que será excluído e pede confirmação.',
        statAllTargets: 'Sessões arquivadas',
        statUnavailable: 'Ilegíveis',
      }

      const CSS = `
        .dsh-cleaner-page { box-sizing: border-box; width: 100%; max-width: 760px; margin: 0 auto; padding: 20px 4px 32px; color: var(--dsw-alias-label-primary, #222); font-family: inherit; font-size: 13px; line-height: 1.45; }
        .dsh-cleaner-page *, .dsh-cleaner-confirm * { box-sizing: border-box; }
        .dsh-cleaner-page h2 { margin: 0; font-size: 19px; line-height: 1.25; font-weight: 600; }
        .dsh-cleaner-page h3 { margin: 0; font-size: 14px; line-height: 1.3; font-weight: 600; }
        .dsh-cleaner-page p { margin: 0; }
        .dsh-cleaner-subtitle { margin-top: 6px; color: var(--dsw-alias-label-secondary, #666); }
        .dsh-cleaner-card { margin-top: 14px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.22)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, transparent); }
        .dsh-cleaner-section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
        .dsh-cleaner-row { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 12px 0; }
        .dsh-cleaner-row + .dsh-cleaner-row { border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.16)); }
        .dsh-cleaner-row-copy { min-width: 0; }
        .dsh-cleaner-help { margin-top: 3px; color: var(--dsw-alias-label-secondary, #666); font-size: 12px; }
        .dsh-cleaner-hint { margin-top: 8px; color: var(--dsw-alias-label-secondary, #666); font-size: 12px; }
        .dsh-cleaner-label { display: block; font-weight: 500; }
        .dsh-cleaner-days { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
        .dsh-cleaner-presets { display: flex; gap: 6px; flex-wrap: wrap; }
        .dsh-cleaner-input, .dsh-cleaner-btn, .dsh-cleaner-select { font: inherit; color: inherit; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.3)); background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, transparent)); }
        .dsh-cleaner-input { width: 82px; padding: 6px 8px; }
        .dsh-cleaner-input:focus-visible, .dsh-cleaner-btn:focus-visible, .dsh-cleaner-switch:focus-visible, .dsh-cleaner-checkbox:focus-visible, .dsh-cleaner-list:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4785ff); outline-offset: 2px; }
        .dsh-cleaner-btn { padding: 7px 11px; cursor: pointer; white-space: nowrap; }
        .dsh-cleaner-btn:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2, rgba(128,128,128,.45)); }
        .dsh-cleaner-btn:disabled { opacity: .5; cursor: not-allowed; }
        .dsh-cleaner-btn-primary { background: var(--dsw-alias-brand-primary, #4785ff); border-color: var(--dsw-alias-brand-primary, #4785ff); color: var(--dsw-alias-label-primary-foreground, #fff); }
        .dsh-cleaner-btn-danger { color: var(--dsw-alias-state-error-primary, #c33); border-color: var(--dsw-alias-state-error-primary, #c33); background: transparent; }
        .dsh-cleaner-btn-danger-strong { color: var(--dsw-alias-label-primary-foreground, #fff); background: var(--dsw-alias-state-error-primary, #c33); border-color: var(--dsw-alias-state-error-primary, #c33); }
        .dsh-cleaner-small { padding: 3px 7px; font-size: 12px; }
        .dsh-cleaner-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
        .dsh-cleaner-switch { position: relative; flex: 0 0 auto; width: 36px; height: 20px; padding: 2px; border: 0; border-radius: 999px; background: var(--dsw-alias-border-l3, rgba(128,128,128,.35)); cursor: pointer; }
        .dsh-cleaner-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary, #4785ff); }
        .dsh-cleaner-switch:disabled { cursor: default; opacity: .5; }
        .dsh-cleaner-switch-thumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-label-primary-foreground, #fff); transition: transform .15s ease; box-shadow: 0 1px 2px rgba(0,0,0,.25); }
        .dsh-cleaner-switch[aria-checked="false"] .dsh-cleaner-switch-thumb { background: var(--dsw-alias-switch-thumb, #fff); }
        .dsh-cleaner-switch[aria-checked="true"] .dsh-cleaner-switch-thumb { transform: translateX(16px); }
        .dsh-cleaner-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
        .dsh-cleaner-stat { padding: 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.08)); min-width: 0; }
        .dsh-cleaner-stat-label { color: var(--dsw-alias-label-secondary, #666); font-size: 11px; }
        .dsh-cleaner-stat-value { margin-top: 3px; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
        .dsh-cleaner-stat-sub { margin-top: 1px; color: var(--dsw-alias-label-secondary, #666); font-size: 11px; }
        .dsh-cleaner-list { margin: 12px 0 0; padding: 0; list-style: none; max-height: 260px; overflow: auto; border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.16)); }
        .dsh-cleaner-list li { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.16)); }
        .dsh-cleaner-list-main { min-width: 0; }
        .dsh-cleaner-list-title { font-weight: 500; overflow-wrap: anywhere; }
        .dsh-cleaner-list-meta { margin-top: 2px; color: var(--dsw-alias-label-secondary, #666); font-size: 11px; }
        .dsh-cleaner-list-side { flex: 0 0 auto; text-align: right; color: var(--dsw-alias-label-secondary, #666); font-size: 11px; }
        .dsh-cleaner-alert { margin-top: 12px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-state-warn-primary, #b8860b); color: var(--dsw-alias-label-primary, inherit); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #b8860b) 10%, transparent); font-size: 12px; }
        .dsh-cleaner-alert-error { border-color: var(--dsw-alias-state-error-primary, #c33); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c33) 10%, transparent); }
        .dsh-cleaner-success { color: var(--dsw-alias-state-success-primary, #287a3e); }
        .dsh-cleaner-error { color: var(--dsw-alias-state-error-primary, #c33); }
        .dsh-cleaner-details { margin-top: 14px; color: var(--dsw-alias-label-secondary, #666); font-size: 12px; }
        .dsh-cleaner-details summary { cursor: pointer; color: var(--dsw-alias-label-primary, inherit); }
        .dsh-cleaner-details p { margin-top: 8px; }
        .dsh-cleaner-history { display: flex; flex-direction: column; gap: 0; margin-top: 10px; }
        .dsh-cleaner-history-row { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 9px 0; border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.16)); }
        .dsh-cleaner-history-time { color: var(--dsw-alias-label-secondary, #666); font-size: 11px; }
        .dsh-cleaner-confirm { margin-top: 14px; padding: 14px; border: 1px solid var(--dsw-alias-state-error-primary, #c33); border-radius: 12px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #c33) 6%, var(--dsw-alias-bg-layer-1, transparent)); outline: none; }
        .dsh-cleaner-confirm:focus-visible { outline: 2px solid var(--dsw-alias-state-error-primary, #c33); outline-offset: 2px; }
        .dsh-cleaner-confirm h3 { font-size: 16px; }
        .dsh-cleaner-confirm .dsh-cleaner-list { max-height: 34vh; }
        .dsh-cleaner-confirm-footer { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
        .dsh-cleaner-checkbox-row { display: flex; gap: 8px; align-items: flex-start; margin-top: 4px; }
        .dsh-cleaner-checkbox { margin-top: 2px; accent-color: var(--dsw-alias-brand-primary, #4785ff); }
        .dsh-cleaner-running { display: flex; flex-direction: column; gap: 6px; margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.08)); outline: none; }
        .dsh-cleaner-running:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4785ff); outline-offset: 2px; }
        .dsh-cleaner-progress { height: 4px; border-radius: 999px; background: var(--dsw-alias-border-l1, rgba(128,128,128,.2)); overflow: hidden; }
        .dsh-cleaner-progress > span { display: block; height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary, #4785ff); }
        .dsh-cleaner-icon { display: block; }
        @media (max-width: 560px) {
          .dsh-cleaner-page { padding-left: 0; padding-right: 0; }
          .dsh-cleaner-card { padding: 13px; }
          .dsh-cleaner-row { align-items: flex-start; flex-direction: column; gap: 10px; }
          .dsh-cleaner-days { justify-content: flex-start; }
          .dsh-cleaner-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .dsh-cleaner-actions .dsh-cleaner-btn { width: 100%; }
          .dsh-cleaner-section-head { gap: 10px; }
        }
      `

      function documentLocale() {
        if (typeof document === 'undefined') return undefined
        const lang = document.documentElement?.lang
        return typeof lang === 'string' && lang !== '' ? lang : undefined
      }

      function formatDate(value) {
        if (!Number.isFinite(value) || value <= 0) return '—'
        try {
          return new Intl.DateTimeFormat(documentLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
        } catch {
          return new Date(value).toLocaleString(documentLocale())
        }
      }

      function formatBytes(value) {
        if (!Number.isFinite(value) || value <= 0) return '0 KB'
        const units = ['B', 'KB', 'MB', 'GB', 'TB']
        let size = value
        let index = 0
        while (size >= 1024 && index < units.length - 1) {
          size /= 1024
          index += 1
        }
        return `${new Intl.NumberFormat(documentLocale(), { maximumFractionDigits: 1 }).format(size)} ${units[index]}`
      }

      function triggerLabel(trigger, t) {
        if (trigger === 'manual') return t('triggerManual')
        if (trigger === 'startup') return t('triggerStartup')
        if (trigger === 'enabled') return t('triggerEnabled')
        return t('triggerAutomatic')
      }

      const RUN_ERROR_KEYS = {
        'session-delete-failed': 'errorSessionDeleteFailed',
        'session-delete-unconfirmed': 'errorSessionDeleteFailed',
        'session-identity-changed': 'errorSessionIdentityChanged',
        'session-unavailable': 'errorSessionUnavailable',
        'session-cache-incomplete': 'errorSessionUnavailable',
        'session-inventory-invalid': 'errorSessionUnavailable',
        'session-not-persisted': 'errorSessionUnavailable',
        'session-flush-failed': 'errorSessionUnavailable',
        'session-read-failed': 'errorSessionUnavailable',
        'session-location-unsafe': 'errorSessionLocationUnsafe',
        'session-location-unavailable': 'errorSessionLocationUnsafe',
        'session-persistence-unavailable': 'errorSessionPersistenceUnavailable',
        'deletion-unsupported': 'unsupportedError',
        'session-live-unsupported': 'errorSessionLiveUnsupported',
        'session-live-failed': 'errorSessionLiveUnsupported',
        'session-agent-detach-failed': 'errorSessionLiveUnsupported',
        'session-agent-dispose-failed': 'errorSessionLiveUnsupported',
        'session-detach-failed': 'errorSessionLiveUnsupported',
        'session-busy': 'errorSessionLiveUnsupported',
        'session-live-purge-pending': 'errorSessionLiveUnsupported',
        'attachment-root-unavailable': 'errorAttachmentRootUnavailable',
        'attachment-store-unavailable': 'errorAttachmentRootUnavailable',
        'attachment-delete-failed': 'errorAttachmentDeleteFailed',
        'attachment-delete-unsafe': 'errorAttachmentDeleteFailed',
        'attachment-id-invalid': 'errorAttachmentDeleteFailed',
        'attachment-cleanup-failed': 'errorAttachmentCleanupFailed',
        'metadata-cleanup-failed': 'errorMetadataCleanupFailed',
        'run-failed': 'errorRunFailed',
        'projection-cache-unavailable': 'errorProjectionCacheUnavailable',
        'pending-write-failed': 'errorPendingWriteFailed',
      }

      function runErrorLabel(code, t) {
        const key = typeof code === 'string' ? RUN_ERROR_KEYS[code] : undefined
        return key === undefined ? t('errorUnknown', { code: typeof code === 'string' && code !== '' ? code : 'error' }) : t(key)
      }

      function historyErrorCodes(run, t) {
        const errors = Array.isArray(run?.errors) ? run.errors : []
        const counts = new Map()
        for (const error of errors) {
          const code = typeof error?.code === 'string' ? error.code : 'error'
          const label = runErrorLabel(code, t)
          counts.set(label, (counts.get(label) ?? 0) + 1)
        }
        return [...counts.entries()]
          .map(([label, count]) => count > 1 ? `${label} ×${count}` : label)
          .join('; ')
      }

      function errorText(error, t) {
        const code = error?.code
        if (code === 'plan-changed') return t('planChanged')
        if (code === 'busy') return t('busyError')
        if (code === 'deletion-unsupported') return t('unsupportedError')
        if (code === 'settings-invalid') return t('settingsInvalid')
        if (typeof code === 'string' && RUN_ERROR_KEYS[code] !== undefined) return runErrorLabel(code, t)
        if (typeof code === 'string' && code !== '') return t('requestFailed', { code })
        return t('genericError')
      }

      async function api(path, body) {
        const init = { method: body === undefined ? 'GET' : 'POST', headers: {} }
        if (body !== undefined) {
          init.headers['content-type'] = 'application/json'
          init.headers['x-dsh-cleaner'] = '1'
          init.body = JSON.stringify(body)
        }
        const response = await fetch(BASE + path, init)
        const text = await response.text()
        let payload = {}
        if (text !== '') {
          try {
            payload = JSON.parse(text)
          } catch {
            payload = {}
          }
        }
        if (!response.ok) {
          const error = new Error(payload.message || `HTTP ${response.status}`)
          error.code = payload.code
          error.status = response.status
          throw error
        }
        return payload
      }

      function CleanerIcon({ size = 20, active = false }) {
        return h('svg', {
          className: 'dsh-cleaner-icon',
          width: size,
          height: size,
          viewBox: '0 0 36 36',
          fill: 'none',
          'aria-hidden': true,
        },
        h('path', { d: 'M10.5 12.5h15', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', opacity: active ? 1 : 0.85 }),
        h('path', { d: 'M14 12.5v-2a1.8 1.8 0 0 1 1.8-1.8h4.4A1.8 1.8 0 0 1 22 10.5v2', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', opacity: active ? 1 : 0.85 }),
        h('path', { d: 'M12.2 15.2h11.6l-1 12.3a2.2 2.2 0 0 1-2.2 2H15.4a2.2 2.2 0 0 1-2.2-2l-1-12.3Z', fill: 'currentColor', fillOpacity: 0.12, stroke: 'currentColor', strokeWidth: 2.2, strokeLinejoin: 'round', opacity: active ? 1 : 0.85 }),
        h('circle', { cx: 23.8, cy: 23.8, r: 5.2, fill: 'var(--dsw-alias-bg-layer-1, #fff)', stroke: 'var(--dsw-alias-state-warn-primary, #d97736)', strokeWidth: 2.1 }),
        h('path', { d: 'M23.8 20.9v3.2l2.1 1.3', stroke: 'var(--dsw-alias-state-warn-primary, #d97736)', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      }

      function ListRows({ roots, t, label }) {
        if (!Array.isArray(roots) || roots.length === 0) return null
        return h('ul', {
          className: 'dsh-cleaner-list',
          tabIndex: 0,
          'aria-label': label ?? t('previewTitle'),
        },
          roots.map(root => h('li', { key: root.sessionId },
            h('div', { className: 'dsh-cleaner-list-main' },
              h('div', { className: 'dsh-cleaner-list-title' }, root.title || t('untitled')),
              h('div', { className: 'dsh-cleaner-list-meta' },
                t('activityLabel', { date: formatDate(root.lastActivity) }),
                ' · ',
                t('previewSessions', { count: root.targetCount }),
                root.workspace?.title ? ` · ${t('workspaceLabel', { name: root.workspace.title })}` : '')),
            h('div', { className: 'dsh-cleaner-list-side' },
              t('previewSubagents', { count: root.subagentCount }),
              h('br'),
              t('previewSize', { size: formatBytes(root.bytes) })))))
      }

      function DialogList({ preview, t }) {
        if (!preview) return null
        const limit = preview.scope === 'all' ? 24 : 100
        const shown = preview.roots.slice(0, limit)
        const hiddenByDialog = Math.max(0, preview.counts.roots - shown.length)
        return h(React.Fragment, null,
          h(ListRows, { roots: shown, t, label: t('dialogListTitle') }),
          hiddenByDialog > 0
            ? h('p', { className: 'dsh-cleaner-hint' }, t('dialogMore', { count: hiddenByDialog }))
            : null)
      }

      function CleanerPage({ t }) {
        const [state, setState] = useState(null)
        const [preview, setPreview] = useState(null)
        const [previewError, setPreviewError] = useState(null)
        const [loadError, setLoadError] = useState(null)
        const [initializing, setInitializing] = useState(true)
        const [reloadTick, setReloadTick] = useState(0)
        const [formEnabled, setFormEnabled] = useState(false)
        const [formDays, setFormDays] = useState('30')
        const [saveStatus, setSaveStatus] = useState('idle')
        const [saveError, setSaveError] = useState(null)
        const [actionError, setActionError] = useState(null)
        const [dialog, setDialog] = useState(null)
        const [dialogAck, setDialogAck] = useState(false)
        const [dialogError, setDialogError] = useState(null)
        const [dialogBusy, setDialogBusy] = useState(false)
        const [previewBusy, setPreviewBusy] = useState(false)
        const [focusRunning, setFocusRunning] = useState(false)
        const mounted = useRef(true)
        const confirmRef = useRef(null)
        const runningRef = useRef(null)
        const returnFocusRef = useRef(null)
        const lastRunIdRef = useRef(null)

        useEffect(() => {
          mounted.current = true
          return () => {
            mounted.current = false
          }
        }, [])

        useEffect(() => {
          lastRunIdRef.current = state?.history?.[0]?.id ?? null
        }, [state?.history?.[0]?.id])

        async function refreshPreview() {
          try {
            const result = await api('/preview', { scope: 'expired' })
            if (!mounted.current) return
            setPreview(result.preview)
            setPreviewError(null)
          } catch (error) {
            if (!mounted.current) return
            if (error?.code === 'busy') setPreviewError(null)
            else setPreviewError(errorText(error, t))
          }
        }

        async function refreshViews() {
          try {
            const fresh = await api('/state?fresh=1')
            if (!mounted.current) return
            setState(fresh.state)
          } catch (error) {
            if (mounted.current) setLoadError(errorText(error, t))
          }
          await refreshPreview()
        }

        useEffect(() => {
          let cancelled = false
          setInitializing(true)
          setLoadError(null)
          async function load() {
            try {
              const stateResult = await api('/state?fresh=1')
              if (cancelled) return
              setState(stateResult.state)
              setFormEnabled(stateResult.state.settings.enabled)
              setFormDays(String(stateResult.state.settings.retentionDays))
              setInitializing(false)
              try {
                const previewResult = await api('/preview', { scope: 'expired' })
                if (!cancelled) {
                  setPreview(previewResult.preview)
                  setPreviewError(null)
                }
              } catch (error) {
                if (!cancelled) {
                  if (error?.code !== 'busy') setPreviewError(errorText(error, t))
                }
              }
            } catch (error) {
              if (!cancelled) {
                setLoadError(errorText(error, t))
                setInitializing(false)
              }
            }
          }
          void load()
          return () => { cancelled = true }
        }, [t, reloadTick])

        useEffect(() => {
          const runId = state?.running?.id ?? null
          if (runId === null) return undefined
          let cancelled = false
          let finished = false
          const timer = setInterval(async () => {
            if (finished) return
            try {
              const result = await api('/state')
              if (cancelled) return
              if (result.state.running !== null) {
                setState(result.state)
                return
              }
              finished = true
              clearInterval(timer)
              // A run that finished while an automatic check was deferred
              // starts that check immediately. Give it a moment to appear so
              // the page can follow it instead of stopping at the gap.
              await new Promise(resolve => setTimeout(resolve, 250))
              let settled = result.state
              try {
                const followUp = await api('/state')
                if (cancelled) return
                settled = followUp.state
                if (settled.running !== null) {
                  setState(settled)
                  return
                }
              } catch {
                // Fall back to the completion state and refresh the preview.
              }
              if (cancelled) return
              setState(settled)
              await refreshViews()
            } catch {
              // A transient poll failure is shown by the next successful poll.
            }
          }, 2000)
          return () => {
            cancelled = true
            clearInterval(timer)
          }
          // refreshViews is intentionally read from the render that started
          // the poll; it only touches setters and stable refs.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [state?.running?.id, t])

        useEffect(() => {
          if (state?.running) return undefined
          const timer = setInterval(async () => {
            try {
              const result = await api('/state')
              if (!mounted.current) return
              const previousRunId = lastRunIdRef.current
              const nextRunId = result.state.history?.[0]?.id ?? null
              setState(result.state)
              if (result.state.running === null && nextRunId !== previousRunId) {
                lastRunIdRef.current = nextRunId
                await refreshPreview()
              }
            } catch {
              // Idle polling is best-effort.
            }
          }, 30000)
          return () => clearInterval(timer)
        }, [state?.running, t])

        useEffect(() => {
          if (dialog !== null) confirmRef.current?.focus()
        }, [dialog])

        useEffect(() => {
          if (!focusRunning) return
          runningRef.current?.focus?.()
          setFocusRunning(false)
        }, [focusRunning, state?.running?.id])

        if (state === null) {
          return h(React.Fragment, null,
            h('style', null, CSS),
            h('div', { className: 'dsh-cleaner-page' },
              h('h2', null, t('pageTitle')),
              h('p', { className: 'dsh-cleaner-subtitle' }, t('pageSubtitle')),
              loadError === null
                ? h('div', { className: 'dsh-cleaner-card' }, h('p', null, t('loading')))
                : h('div', { className: 'dsh-cleaner-card' },
                    h('p', { className: 'dsh-cleaner-alert dsh-cleaner-alert-error' }, loadError),
                    h('div', { className: 'dsh-cleaner-actions' },
                      h('button', {
                        type: 'button',
                        className: 'dsh-cleaner-btn',
                        onClick: () => setReloadTick(value => value + 1),
                      }, t('retry'))))))
        }

        const running = state.running
        const capabilityProblem = state.capability?.status === 'blocked'
          ? (state.capability.code === 'deletion-unsupported' ? t('capabilityUnsupported') : t('capabilityUnsafe'))
          : null
        const autoErrorText = state.lastAutoError === null || state.lastAutoError === undefined
          ? null
          : t('automaticCheckFailed', { reason: runErrorLabel(state.lastAutoError.code, t) })
        const days = Number(formDays)
        const formDirty = formEnabled !== state.settings.enabled || days !== state.settings.retentionDays
        const canManual = state.capability?.status === 'ready' && !running && !dialogBusy && saveStatus !== 'saving'
        const canPurgeExpired = canManual && ((state.expired?.roots ?? 0) > 0 || state.pending.cleanup > 0 || state.pending.attachments > 0)
        const canPurgeAll = canManual && ((state.archived?.roots ?? 0) > 0 || state.pending.cleanup > 0 || state.pending.attachments > 0)
        const runningProgress = running
          ? (running.phase === 'planning'
              ? t('runningPlanning')
              : t('runningProgress', { processed: running.processedTargets ?? 0, total: running.totalTargets ?? 0 }))
          : ''
        const progressValue = running && running.phase !== 'planning' && running.totalTargets > 0
          ? Math.max(0, Math.min(100, Math.round((running.processedTargets / running.totalTargets) * 100)))
          : 0

        async function save() {
          if (!Number.isInteger(days) || days < 1 || days > 3650) {
            setSaveStatus('error')
            setSaveError(t('retentionInvalid'))
            return
          }
          setSaveStatus('saving')
          setSaveError(null)
          try {
            const result = await api('/settings', { enabled: formEnabled, retentionDays: days })
            if (!mounted.current) return
            setState(result.state)
            setFormEnabled(result.state.settings.enabled)
            setFormDays(String(result.state.settings.retentionDays))
            setSaveStatus('saved')
            setActionError(null)
            void refreshViews()
          } catch (error) {
            if (!mounted.current) return
            setSaveStatus('error')
            setSaveError(errorText(error, t))
          }
        }

        async function openPreview(scope, triggerElement) {
          returnFocusRef.current = triggerElement ?? null
          setActionError(null)
          setDialogError(null)
          setDialogAck(false)
          setPreviewBusy(true)
          try {
            const result = await api('/preview', { scope })
            if (!mounted.current) return
            setDialog({
              scope,
              preview: result.preview,
              pending: { cleanup: state.pending.cleanup, attachments: state.pending.attachments },
            })
          } catch (error) {
            if (!mounted.current) return
            if (error?.code === 'busy') {
              setActionError(t('busyError'))
              void refreshPreview()
            } else {
              setActionError(errorText(error, t))
            }
          } finally {
            if (mounted.current) setPreviewBusy(false)
          }
        }

        async function confirmPurge() {
          if (dialog === null || dialogBusy) return
          const requireAck = dialog.scope === 'all' && dialog.preview.counts.roots > 0
          if (requireAck && !dialogAck) return
          setDialogBusy(true)
          setDialogError(null)
          try {
            await api('/purge', {
              scope: dialog.scope,
              fingerprint: dialog.preview.fingerprint,
              confirmed: true,
            })
            if (!mounted.current) return
            setDialog(null)
            setDialogAck(false)
            setPreview(null)
            setActionError(null)
            try {
              const result = await api('/state')
              if (!mounted.current) return
              setState(result.state)
              if (result.state.running === null) await refreshViews()
              else setFocusRunning(true)
            } catch {
              // The running poll or the next idle poll will recover.
            }
          } catch (error) {
            if (!mounted.current) return
            if (error?.code === 'plan-changed') {
              setDialogError(t('planChanged'))
              try {
                const fresh = await api('/preview', { scope: dialog.scope })
                if (mounted.current) setDialog({ scope: dialog.scope, preview: fresh.preview, pending: dialog.pending })
                if (mounted.current) setDialogAck(false)
              } catch {
                // Keep the plan-changed message and let the person close and retry.
              }
            } else {
              setDialogError(errorText(error, t))
            }
          } finally {
            if (mounted.current) setDialogBusy(false)
          }
        }

        function closeDialog() {
          if (dialogBusy) return
          setDialog(null)
          setDialogAck(false)
          setDialogError(null)
          returnFocusRef.current?.focus?.()
        }

        function confirmationElement() {
          if (dialog === null) return null
          const isAll = dialog.scope === 'all'
          const counts = dialog.preview.counts
          const pending = dialog.pending ?? { cleanup: 0, attachments: 0 }
          const onlyPending = counts.roots === 0 && counts.targets === 0
            && (pending.cleanup > 0 || pending.attachments > 0)
          const requireAck = isAll && counts.roots > 0
          return h('section', {
            className: 'dsh-cleaner-confirm',
            ref: confirmRef,
            tabIndex: -1,
            role: 'region',
            'aria-labelledby': 'dsh-cleaner-confirm-title',
          },
          h('h3', { id: 'dsh-cleaner-confirm-title' },
            t(onlyPending ? 'dialogPendingTitle' : (isAll ? 'dialogAllTitle' : 'dialogExpiredTitle'))),
          h('p', null, onlyPending
            ? t('dialogPendingOnlyBody')
            : t(isAll ? 'dialogAllBody' : 'dialogExpiredBody', {
                roots: counts.roots,
                targets: counts.targets,
              })),
          counts.unavailable > 0
            ? h('p', { className: 'dsh-cleaner-alert' }, t('dialogUnavailable', { count: counts.unavailable }))
            : null,
          h('p', { className: 'dsh-cleaner-help' }, t('dialogCannotUndo')),
          counts.roots > 0
            ? h(React.Fragment, null,
                h('div', { className: 'dsh-cleaner-list-title' }, t('dialogListTitle')),
                h(DialogList, { preview: dialog.preview, t }))
            : null,
          (pending.cleanup > 0 || pending.attachments > 0)
            ? h('p', { className: 'dsh-cleaner-hint' }, t('dialogPending', {
                cleanup: pending.cleanup,
                attachments: pending.attachments,
              }))
            : null,
          requireAck
            ? h('label', { className: 'dsh-cleaner-checkbox-row' },
                h('input', {
                  type: 'checkbox',
                  className: 'dsh-cleaner-checkbox',
                  checked: dialogAck,
                  onChange: event => setDialogAck(event.target.checked),
                  disabled: dialogBusy,
                }),
                h('span', null, t('dialogAllAck')))
            : null,
          dialogError !== null
            ? h('p', { className: 'dsh-cleaner-alert dsh-cleaner-alert-error', role: 'alert' }, dialogError)
            : null,
          h('div', { className: 'dsh-cleaner-confirm-footer' },
            h('button', {
              type: 'button',
              className: 'dsh-cleaner-btn',
              onClick: closeDialog,
              disabled: dialogBusy,
            }, t('cancel')),
            h('button', {
              type: 'button',
              className: 'dsh-cleaner-btn dsh-cleaner-btn-danger-strong',
              onClick: confirmPurge,
              disabled: dialogBusy || (requireAck && !dialogAck),
            }, dialogBusy ? t('starting') : (onlyPending ? t('confirmPending') : t(isAll ? 'confirmAll' : 'confirmExpired')))))
        }

        const history = Array.isArray(state.history) ? state.history : []
        const latestHistory = history.slice(0, 10)

        return h(React.Fragment, null,
          h('style', null, CSS),
          h('div', { className: 'dsh-cleaner-page' },
            h('header', null,
              h('h2', null, t('pageTitle')),
              h('p', { className: 'dsh-cleaner-subtitle' }, t('pageSubtitle'))),
            capabilityProblem !== null
              ? h('p', { className: 'dsh-cleaner-alert dsh-cleaner-alert-error' }, capabilityProblem)
              : null,
            state.settingsIssue !== null
              ? h('p', { className: 'dsh-cleaner-alert' }, t('settingsIssue'))
              : null,
            autoErrorText !== null
              ? h('p', { className: 'dsh-cleaner-alert dsh-cleaner-alert-error', role: 'alert' }, autoErrorText)
              : null,
            h('section', { className: 'dsh-cleaner-card', 'aria-labelledby': 'dsh-cleaner-retention-title' },
              h('h3', { id: 'dsh-cleaner-retention-title' }, t('autoTitle')),
              h('div', { className: 'dsh-cleaner-row' },
                h('div', { className: 'dsh-cleaner-row-copy' },
                  h('label', { className: 'dsh-cleaner-label', htmlFor: 'dsh-cleaner-days' }, t('retentionLabel')),
                  h('p', { id: 'dsh-cleaner-days-help', className: 'dsh-cleaner-help' }, t('retentionHelp'))),
                h('div', { className: 'dsh-cleaner-days' },
                  h('input', {
                    id: 'dsh-cleaner-days',
                    className: 'dsh-cleaner-input',
                    type: 'number',
                    min: 1,
                    max: 3650,
                    step: 1,
                    value: formDays,
                    inputMode: 'numeric',
                    'aria-describedby': 'dsh-cleaner-days-help',
                    disabled: saveStatus === 'saving',
                    onChange: event => { setFormDays(event.target.value); setSaveStatus('idle') },
                  }),
                  h('span', null, t('retentionUnit')),
                  h('div', { className: 'dsh-cleaner-presets', role: 'group', 'aria-label': t('presetsLabel') },
                    [7, 30, 90, 365].map(daysValue => h('button', {
                      key: daysValue,
                      type: 'button',
                      className: 'dsh-cleaner-btn dsh-cleaner-small',
                      'aria-label': t('presetDays', { count: daysValue }),
                      disabled: saveStatus === 'saving',
                      onClick: () => { setFormDays(String(daysValue)); setSaveStatus('idle') },
                    }, String(daysValue)))))),
              h('div', { className: 'dsh-cleaner-row' },
                h('div', { className: 'dsh-cleaner-row-copy' },
                  h('span', { className: 'dsh-cleaner-label' }, t('automaticLabel')),
                  h('p', { id: 'dsh-cleaner-auto-help', className: 'dsh-cleaner-help' }, t(formEnabled ? 'automaticHelpOn' : 'automaticHelpOff'))),
                h('button', {
                  type: 'button',
                  role: 'switch',
                  className: 'dsh-cleaner-switch',
                  'aria-checked': formEnabled,
                  'aria-label': t('automaticLabel'),
                  'aria-describedby': 'dsh-cleaner-auto-help',
                  disabled: saveStatus === 'saving',
                  onClick: () => { setFormEnabled(value => !value); setSaveStatus('idle') },
                }, h('span', { className: 'dsh-cleaner-switch-thumb' }))),
              running
                ? h('p', { className: 'dsh-cleaner-hint' }, t('settingsNote'))
                : null,
              h('div', { className: 'dsh-cleaner-actions' },
                h('button', {
                  type: 'button',
                  className: 'dsh-cleaner-btn dsh-cleaner-btn-primary',
                  onClick: save,
                  disabled: saveStatus === 'saving' || !formDirty,
                }, saveStatus === 'saving' ? t('saving') : t('save')),
                h('span', { role: 'status', 'aria-live': 'polite', className: saveStatus === 'error' ? 'dsh-cleaner-error' : 'dsh-cleaner-success' },
                  saveStatus === 'saved'
                    ? t('saved')
                    : saveStatus === 'error'
                      ? (saveError ?? t('genericError'))
                      : '')),
              formDirty
                ? h('p', { className: 'dsh-cleaner-hint' }, t('unsavedHint'))
                : null,
              h('p', { className: 'dsh-cleaner-help' }, t('saveHelp'))),
            h('section', { className: 'dsh-cleaner-card', 'aria-labelledby': 'dsh-cleaner-overview-title' },
              h('h3', { id: 'dsh-cleaner-overview-title' }, t('overviewTitle')),
              h('div', { className: 'dsh-cleaner-stats' },
                h('div', { className: 'dsh-cleaner-stat' },
                  h('div', { className: 'dsh-cleaner-stat-label' }, t('statsArchived')),
                  h('div', { className: 'dsh-cleaner-stat-value' }, state.archived?.total ?? t('statsNone')),
                  state.archived?.unavailable > 0
                    ? h('div', { className: 'dsh-cleaner-stat-sub' }, `${t('statUnavailable')}: ${state.archived.unavailable}`)
                    : null),
                h('div', { className: 'dsh-cleaner-stat' },
                  h('div', { className: 'dsh-cleaner-stat-label' }, t('statsExpired')),
                  h('div', { className: 'dsh-cleaner-stat-value' }, state.expired?.roots ?? t('statsNone')),
                  h('div', { className: 'dsh-cleaner-stat-sub' }, t('statsExpiredTargets') + ': ' + (state.expired?.targets ?? t('statsNone')))),
                h('div', { className: 'dsh-cleaner-stat' },
                  h('div', { className: 'dsh-cleaner-stat-label' }, t('statsNextCheck')),
                  h('div', { className: 'dsh-cleaner-stat-value', style: { fontSize: 13 } },
                    state.settings.enabled
                      ? (state.nextCheckAt ? formatDate(state.nextCheckAt) : t('statsNone'))
                      : t('statsPaused'))),
                h('div', { className: 'dsh-cleaner-stat' },
                  h('div', { className: 'dsh-cleaner-stat-label' }, t('statAllTargets')),
                  h('div', { className: 'dsh-cleaner-stat-value' }, state.archived?.targets ?? t('statsNone')),
                  h('div', { className: 'dsh-cleaner-stat-sub' }, t('previewSize', { size: formatBytes(state.archived?.bytes ?? 0) })))),
              running
                ? h('div', {
                    className: 'dsh-cleaner-running',
                    role: 'status',
                    'aria-live': 'polite',
                    ref: runningRef,
                    tabIndex: -1,
                  },
                    h('strong', null, t('runningTitle')),
                    h('span', null, runningProgress),
                    h('div', { className: 'dsh-cleaner-progress', 'aria-hidden': true },
                      h('span', { style: { width: `${progressValue}%` } })),
                    h('span', { className: 'dsh-cleaner-help' },
                      t('runningResult', { deleted: running.deletedTargets ?? 0, failed: running.failedTargets ?? 0 })))
                : null,
              h('p', { className: 'dsh-cleaner-hint' }, t('purgeHelp')),
              h('div', { className: 'dsh-cleaner-actions' },
                h('button', {
                  type: 'button',
                  className: 'dsh-cleaner-btn dsh-cleaner-btn-danger',
                  onClick: event => openPreview('expired', event.currentTarget),
                  disabled: !canPurgeExpired || previewBusy,
                }, t('purgeExpired')),
                h('button', {
                  type: 'button',
                  className: 'dsh-cleaner-btn dsh-cleaner-btn-danger',
                  onClick: event => openPreview('all', event.currentTarget),
                  disabled: !canPurgeAll || previewBusy,
                }, t('purgeAll'))),
              previewBusy
                ? h('p', { className: 'dsh-cleaner-hint', role: 'status' }, t('previewLoading'))
                : null,
              actionError !== null
                ? h('p', { className: 'dsh-cleaner-alert dsh-cleaner-alert-error', role: 'alert' }, actionError)
                : null,
              (state.pending.cleanup > 0 || state.pending.attachments > 0)
                ? h('p', { className: 'dsh-cleaner-hint' }, t('pending', {
                    cleanup: state.pending.cleanup,
                    attachments: state.pending.attachments,
                  }))
                : null),
            dialog !== null ? confirmationElement() : null,
            h('section', { className: 'dsh-cleaner-card', 'aria-labelledby': 'dsh-cleaner-preview-title' },
              h('h3', { id: 'dsh-cleaner-preview-title' }, t('previewTitle')),
              previewError !== null
                ? h('p', { className: 'dsh-cleaner-alert dsh-cleaner-alert-error' }, previewError)
                : preview === null
                  ? h('p', { className: 'dsh-cleaner-hint' }, t(previewBusy ? 'previewLoading' : 'statsNone'))
                  : h(React.Fragment, null,
                      preview.counts.unavailable > 0
                        ? h('p', { className: 'dsh-cleaner-alert' }, t('previewUnavailable', { count: preview.counts.unavailable }))
                        : null,
                      preview.roots.length === 0
                        ? preview.counts.unavailable === 0
                          ? h('p', { className: 'dsh-cleaner-hint' }, t('previewEmpty'))
                          : null
                        : h(React.Fragment, null,
                            h(ListRows, { roots: preview.roots, t, label: t('previewTitle') }),
                            preview.rootsTruncated
                              ? h('p', { className: 'dsh-cleaner-hint' }, t('previewMore', {
                                  shown: preview.roots.length,
                                  total: preview.counts.roots,
                                }))
                              : null)),
            h('details', { className: 'dsh-cleaner-details' },
              h('summary', null, t('detailsTitle')),
              h('p', null, t('detailsDeleted')),
              h('p', null, t('detailsPreserved')),
              h('p', null, t('detailsAutomation'))),
            h('section', { className: 'dsh-cleaner-card', 'aria-labelledby': 'dsh-cleaner-history-title' },
              h('h3', { id: 'dsh-cleaner-history-title' }, t('historyTitle')),
              latestHistory.length === 0
                ? h('p', { className: 'dsh-cleaner-hint' }, t('historyEmpty'))
                : h('div', { className: 'dsh-cleaner-history' },
                    latestHistory.map(run => h('div', { key: run.id, className: 'dsh-cleaner-history-row' },
                      h('div', null,
                        h('div', null,
                          `${triggerLabel(run.trigger, t)} · ${run.scope === 'all' ? t('scopeAll') : t('scopeExpired')}`),
                        h('div', { className: 'dsh-cleaner-list-meta' },
                          t('historySummary', { roots: run.deletedRoots ?? 0, sessions: run.deletedSessions ?? 0 }),
                          run.deletedBytes > 0 ? ` · ${t('historyBytes', { size: formatBytes(run.deletedBytes) })}` : '',
                          run.failedTargets > 0 ? ` · ${t('historyFailed', { count: run.failedTargets })}` : '',
                          run.attachmentsDeleted > 0 ? ` · ${t('historyAttachments', { count: run.attachmentsDeleted })}` : '',
                          run.attachmentReadFailures > 0 ? ` · ${t('historyAttachmentReadFailures', { count: run.attachmentReadFailures })}` : '',
                          run.skippedRoots > 0 ? ` · ${t('historySkipped', { count: run.skippedRoots })}` : '',
                          run.pendingCleanup > 0 ? ` · ${t('historyPending', { count: run.pendingCleanup })}` : ''),
                          Array.isArray(run.errors) && run.errors.length > 0
                            ? h('div', { className: 'dsh-cleaner-error' }, `${t('historyErrors')}: ${historyErrorCodes(run, t)}`)
                            : null),
                      h('div', { className: 'dsh-cleaner-history-time' }, formatDate(run.finishedAt))))))),
            ))
      }

      function apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en, pt }), 'dsh-cleaner: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-cleaner',
          order: 75,
          label: () => t('navLabel'),
          locale: NS,
        }, CleanerPage))
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'dsh-cleaner',
          order: 75,
        }, CleanerIcon))
      }

      return { inject: ['locale', 'slots'], apply }
    },
  })
})(window)
