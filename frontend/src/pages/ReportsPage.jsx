import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Info,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Input,
  MetricCard,
  Select,
  StatusBadge,
  useToast,
} from '../components/ui';
import { useDashboardData } from '../data/DashboardContext';
import {
  buildAuctionDividendReport,
  buildCollectionReport,
  buildGroupFinancialReport,
  buildInitialPaymentReport,
  buildMemberStatement,
  buildNotificationActivityReport,
  buildPayoutReport,
} from '../domain/reportsEngine';
import {
  exportReportToExcel,
  exportReportToPdf,
  formatPdfCurrency,
} from '../utils/exportEngine';
import { cn, formatCurrency, formatDate } from '../utils/formatters';

const REPORT_TABS = [
  { id: 'collection', label: 'Collection report' },
  { id: 'member', label: 'Member statement' },
  { id: 'group', label: 'Group financial' },
  { id: 'auction', label: 'Auction & dividend' },
  { id: 'payout', label: 'Payout report' },
  { id: 'initial', label: 'Initial payments' },
  { id: 'notifications', label: 'Notifications (mock)' },
  { id: 'reconciliation', label: 'Reconciliation' },
];

export function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { addToast } = useToast();
  const {
    allocations,
    auctions,
    dividends,
    enrollments,
    friendshipRecipients,
    groups,
    initialObligations,
    members,
    notificationQueue,
    payouts,
    reconciliation,
    referenceDate,
    schedules,
    settings,
    transactions,
  } = useDashboardData();

  const paramTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    REPORT_TABS.some((t) => t.id === paramTab) ? paramTab : 'collection'
  );
  const [exportingType, setExportingType] = useState(null); // 'pdf' | 'excel' | null

  useEffect(() => {
    if (paramTab && REPORT_TABS.some((t) => t.id === paramTab)) {
      setActiveTab(paramTab);
    }
  }, [paramTab]);

  function handleTabChange(nextId) {
    setActiveTab(nextId);
    setSearchParams({ tab: nextId }, { replace: true });
  }

  // --- Shared / Per-report filter states ---
  const [colMonth, setColMonth] = useState('all');
  const [colYear, setColYear] = useState('2026');
  const [colGroupId, setColGroupId] = useState('all');
  const [colMemberId, setColMemberId] = useState('all');
  const [colStatus, setColStatus] = useState('all');
  const [colDateFrom, setColDateFrom] = useState('');
  const [colDateTo, setColDateTo] = useState('');

  const [stmtMemberId, setStmtMemberId] = useState(() => members[0]?.id || '');
  const [stmtDateFrom, setStmtDateFrom] = useState('');
  const [stmtDateTo, setStmtDateTo] = useState('');

  const [grpFilterId, setGrpFilterId] = useState('all');
  const [aucGroupId, setAucGroupId] = useState('all');
  const [aucStatus, setAucStatus] = useState('all');
  const [payGroupId, setPayGroupId] = useState('all');
  const [payStatus, setPayStatus] = useState('all');
  const [initGroupId, setInitGroupId] = useState('all');
  const [initTreatment, setInitTreatment] = useState('all');
  const [ntfChannel, setNtfChannel] = useState('all');
  const [ntfStatus, setNtfStatus] = useState('all');

  const monthOptions = useMemo(() => {
    const months = Array.from(
      new Set(schedules.map((s) => String(s.dueDate || '').slice(0, 7)).filter(Boolean))
    ).sort();
    return [
      { value: 'all', label: 'All months' },
      ...months.map((m) => ({ value: m, label: m })),
    ];
  }, [schedules]);

  // Build reports via pure domain engine
  const collectionReport = useMemo(
    () =>
      buildCollectionReport({
        schedules,
        filters: {
          month: colMonth,
          year: colYear,
          dateFrom: colDateFrom,
          dateTo: colDateTo,
          groupId: colGroupId,
          memberId: colMemberId,
          status: colStatus,
        },
      }),
    [colDateFrom, colDateTo, colGroupId, colMemberId, colMonth, colStatus, colYear, schedules]
  );

  const memberStatement = useMemo(
    () =>
      buildMemberStatement({
        memberId: stmtMemberId,
        members,
        groups,
        enrollments,
        schedules,
        initialObligations,
        transactions,
        allocations,
        dividends,
        payouts,
        dateFrom: stmtDateFrom,
        dateTo: stmtDateTo,
      }),
    [
      allocations,
      dividends,
      enrollments,
      groups,
      initialObligations,
      members,
      payouts,
      schedules,
      stmtDateFrom,
      stmtDateTo,
      stmtMemberId,
      transactions,
    ]
  );

  const groupReport = useMemo(
    () =>
      buildGroupFinancialReport({
        groupId: grpFilterId,
        groups,
        enrollments,
        schedules,
        initialObligations,
        auctions,
        friendshipRecipients,
        dividends,
        payouts,
      }),
    [
      auctions,
      dividends,
      enrollments,
      friendshipRecipients,
      groups,
      grpFilterId,
      initialObligations,
      payouts,
      schedules,
    ]
  );

  const auctionReport = useMemo(
    () =>
      buildAuctionDividendReport({
        auctions,
        dividends,
        filters: { groupId: aucGroupId, status: aucStatus },
      }),
    [aucGroupId, aucStatus, auctions, dividends]
  );

  const payoutReport = useMemo(
    () =>
      buildPayoutReport({
        payouts,
        filters: { groupId: payGroupId, status: payStatus },
      }),
    [payGroupId, payStatus, payouts]
  );

  const initialReport = useMemo(
    () =>
      buildInitialPaymentReport({
        initialObligations,
        filters: { groupId: initGroupId, treatment: initTreatment },
      }),
    [initGroupId, initTreatment, initialObligations]
  );

  const notificationReport = useMemo(
    () =>
      buildNotificationActivityReport({
        notificationQueue,
        filters: { channel: ntfChannel, status: ntfStatus },
      }),
    [notificationQueue, ntfChannel, ntfStatus]
  );

  // Build standardized export payload for the active report tab (never exports idempotency keys)
  const activeExportConfig = useMemo(() => {
    const orgName = settings?.organization?.organizationName || 'ChitManager';
    const generatedAt = referenceDate;

    if (activeTab === 'collection') {
      return {
        organizationName: orgName,
        sheetName: 'Collection Report',
        title: 'Collection Report',
        subtitle: `Recovery rate: ${collectionReport.summary.recoveryPct}%`,
        generatedAt,
        filename: `chitmanager-collection-report-${generatedAt}`,
        metadataPairs: [
          ['Period Month', colMonth],
          ['Year', colYear],
          ['Group Filter', colGroupId === 'all' ? 'All Groups' : colGroupId],
          ['Status Filter', colStatus],
          ['Expected', formatPdfCurrency(collectionReport.summary.expected)],
          ['Collected', formatPdfCurrency(collectionReport.summary.collected)],
          ['Outstanding', formatPdfCurrency(collectionReport.summary.outstanding)],
        ],
        columns: [
          { header: 'Installment ID', key: 'id', width: 16 },
          { header: 'Member', key: 'memberName', width: 22 },
          { header: 'Group', key: 'groupName', width: 22 },
          { header: 'Cycle', key: 'cycleLabel', width: 10 },
          { header: 'Due Date', key: 'dueDate', width: 14 },
          { header: 'Expected', key: 'expectedFmt', excelKey: 'expectedNum', align: 'right', width: 15 },
          { header: 'Allocated', key: 'allocatedFmt', excelKey: 'allocatedNum', align: 'right', width: 15 },
          { header: 'Remaining', key: 'remainingFmt', excelKey: 'remainingNum', align: 'right', width: 15 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows: collectionReport.rows.map((r) => ({
          id: r.id,
          memberName: r.memberName,
          groupName: r.groupName,
          cycleLabel: `C${r.cycleNumber}`,
          dueDate: r.dueDate,
          expectedFmt: formatPdfCurrency(r.expectedAmount),
          expectedNum: r.expectedAmount,
          allocatedFmt: formatPdfCurrency(r.allocatedAmount),
          allocatedNum: r.allocatedAmount,
          remainingFmt: formatPdfCurrency(r.remainingBalance),
          remainingNum: r.remainingBalance,
          status: r.status,
        })),
        totalsRow: {
          id: 'TOTAL',
          memberName: `${collectionReport.summary.rowCount} installment(s)`,
          groupName: '',
          cycleLabel: '',
          dueDate: '',
          expectedFmt: formatPdfCurrency(collectionReport.summary.expected),
          expectedNum: collectionReport.summary.expected,
          allocatedFmt: formatPdfCurrency(collectionReport.summary.collected),
          allocatedNum: collectionReport.summary.collected,
          remainingFmt: formatPdfCurrency(collectionReport.summary.outstanding),
          remainingNum: collectionReport.summary.outstanding,
          status: `${collectionReport.summary.recoveryPct}%`,
        },
      };
    }

    if (activeTab === 'member' && memberStatement) {
      const m = memberStatement.member;
      const ledgerRows = [
        ...memberStatement.installmentObligations.map((ob) => ({
          entryType: 'Installment obligation',
          refId: ob.id,
          groupName: ob.groupName,
          date: ob.dueDate,
          chargeFmt: formatPdfCurrency(ob.expectedAmount),
          chargeNum: ob.expectedAmount,
          paymentFmt: formatPdfCurrency(ob.allocatedAmount),
          paymentNum: ob.allocatedAmount,
          balanceFmt: formatPdfCurrency(ob.remainingBalance),
          balanceNum: ob.remainingBalance,
          status: ob.status,
        })),
        ...memberStatement.initialObligations.map((ob) => ({
          entryType: 'Initial payment',
          refId: ob.id,
          groupName: ob.groupName,
          date: ob.dueDate,
          chargeFmt: formatPdfCurrency(ob.expectedAmount),
          chargeNum: ob.expectedAmount,
          paymentFmt: formatPdfCurrency(ob.allocatedAmount),
          paymentNum: ob.allocatedAmount,
          balanceFmt: formatPdfCurrency(ob.remainingBalance),
          balanceNum: ob.remainingBalance,
          status: ob.status,
        })),
        ...memberStatement.transactions.map((tx) => ({
          entryType: tx.transactionType === 'reversal' ? 'Reversal' : 'Payment receipt',
          refId: tx.receiptNumber,
          groupName: tx.groupName,
          date: tx.paymentDate || String(tx.receivedAt).slice(0, 10),
          chargeFmt: '-',
          chargeNum: 0,
          paymentFmt: formatPdfCurrency(
            tx.transactionType === 'reversal' ? -tx.amount : tx.amount
          ),
          paymentNum: tx.transactionType === 'reversal' ? -tx.amount : tx.amount,
          balanceFmt: '-',
          balanceNum: '',
          status: tx.transactionType === 'reversal' ? 'reversed' : tx.status,
        })),
      ];

      return {
        organizationName: orgName,
        sheetName: 'Member Statement',
        title: `Member Statement — ${m.fullName}`,
        subtitle: `${m.id} | Phone: ${m.phone}`,
        generatedAt,
        filename: `chitmanager-member-statement-${m.id}-${generatedAt}`,
        metadataPairs: [
          ['Member', `${m.fullName} (${m.id})`],
          ['Groups', String(memberStatement.participatingGroups.length)],
          ['Period', `${stmtDateFrom || 'Start'} to ${stmtDateTo || 'Current'}`],
          ['Opening Balance', formatPdfCurrency(memberStatement.openingBalance)],
          ['Period Charges', formatPdfCurrency(memberStatement.periodCharges)],
          ['Period Net Payments', formatPdfCurrency(memberStatement.periodNetPayments)],
          ['Closing Outstanding', formatPdfCurrency(memberStatement.closingBalance)],
        ],
        columns: [
          { header: 'Entry Type', key: 'entryType', width: 20 },
          { header: 'Reference / ID', key: 'refId', width: 18 },
          { header: 'Chit Group', key: 'groupName', width: 22 },
          { header: 'Date', key: 'date', width: 13 },
          { header: 'Expected / Charge', key: 'chargeFmt', excelKey: 'chargeNum', align: 'right', width: 16 },
          { header: 'Paid / Net', key: 'paymentFmt', excelKey: 'paymentNum', align: 'right', width: 16 },
          { header: 'Outstanding', key: 'balanceFmt', excelKey: 'balanceNum', align: 'right', width: 16 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows: ledgerRows,
        totalsRow: {
          entryType: 'CLOSING SUMMARY',
          refId: '',
          groupName: '',
          date: '',
          chargeFmt: formatPdfCurrency(memberStatement.periodCharges),
          chargeNum: memberStatement.periodCharges,
          paymentFmt: formatPdfCurrency(memberStatement.periodNetPayments),
          paymentNum: memberStatement.periodNetPayments,
          balanceFmt: formatPdfCurrency(memberStatement.closingBalance),
          balanceNum: memberStatement.closingBalance,
          status: m.status,
        },
      };
    }

    if (activeTab === 'group') {
      return {
        organizationName: orgName,
        sheetName: 'Group Financial Report',
        title: 'Chit Group Financial Report',
        subtitle: 'Auction & Friendship Chit operational comparison',
        generatedAt,
        filename: `chitmanager-group-financial-${generatedAt}`,
        metadataPairs: [
          ['Group Scope', grpFilterId === 'all' ? 'All Chit Groups' : grpFilterId],
          ['Groups Included', String(groupReport.summary.groupCount)],
          ['Expected', formatPdfCurrency(groupReport.summary.expectedCollections)],
          ['Collected', formatPdfCurrency(groupReport.summary.actualCollections)],
          ['Outstanding', formatPdfCurrency(groupReport.summary.outstandingObligations)],
        ],
        columns: [
          { header: 'Group', key: 'groupName', width: 22 },
          { header: 'Type', key: 'groupType', width: 12 },
          { header: 'Members', key: 'membersLabel', width: 10 },
          { header: 'Expected', key: 'expectedFmt', excelKey: 'expectedNum', align: 'right', width: 15 },
          { header: 'Collected', key: 'collectedFmt', excelKey: 'collectedNum', align: 'right', width: 15 },
          { header: 'Outstanding', key: 'outstandingFmt', excelKey: 'outstandingNum', align: 'right', width: 15 },
          { header: 'Recovery', key: 'recoveryLabel', width: 10 },
          { header: 'Cycle Activity', key: 'cycleSummary', width: 20 },
          { header: 'Disbursed Payouts', key: 'disbursedFmt', excelKey: 'disbursedNum', align: 'right', width: 16 },
        ],
        rows: groupReport.rows.map((r) => ({
          groupName: r.group.name,
          groupType: r.group.type,
          membersLabel: `${r.assignedMembers}/${r.group.memberCount}`,
          expectedFmt: formatPdfCurrency(r.expectedCollections),
          expectedNum: r.expectedCollections,
          collectedFmt: formatPdfCurrency(r.actualCollections),
          collectedNum: r.actualCollections,
          outstandingFmt: formatPdfCurrency(r.outstandingObligations),
          outstandingNum: r.outstandingObligations,
          recoveryLabel: `${r.recoveryPct}%`,
          cycleSummary:
            r.group.type === 'Auction'
              ? `${r.completedAuctionsCount} auction(s)`
              : `${r.designatedRecipientsCount} recipient(s)`,
          disbursedFmt: formatPdfCurrency(r.disbursedPayoutTotal),
          disbursedNum: r.disbursedPayoutTotal,
        })),
        totalsRow: {
          groupName: 'TOTAL',
          groupType: '',
          membersLabel: '',
          expectedFmt: formatPdfCurrency(groupReport.summary.expectedCollections),
          expectedNum: groupReport.summary.expectedCollections,
          collectedFmt: formatPdfCurrency(groupReport.summary.actualCollections),
          collectedNum: groupReport.summary.actualCollections,
          outstandingFmt: formatPdfCurrency(groupReport.summary.outstandingObligations),
          outstandingNum: groupReport.summary.outstandingObligations,
          recoveryLabel: '',
          cycleSummary: '',
          disbursedFmt: formatPdfCurrency(groupReport.summary.disbursedPayoutTotal),
          disbursedNum: groupReport.summary.disbursedPayoutTotal,
        },
      };
    }

    if (activeTab === 'auction') {
      return {
        organizationName: orgName,
        sheetName: 'Auction & Dividend',
        title: 'Auction & Dividend Snapshot Report',
        subtitle: 'Calculated from preserved historical calculation snapshots',
        generatedAt,
        filename: `chitmanager-auction-dividend-${generatedAt}`,
        metadataPairs: [
          ['Group Filter', aucGroupId === 'all' ? 'All Auction Groups' : aucGroupId],
          ['Status Filter', aucStatus],
          ['Total Discount', formatPdfCurrency(auctionReport.summary.totalDiscount)],
          ['Total Dividend Pool', formatPdfCurrency(auctionReport.summary.totalDividendPool)],
        ],
        columns: [
          { header: 'Auction ID', key: 'auctionId', width: 14 },
          { header: 'Group', key: 'groupName', width: 22 },
          { header: 'Cycle', key: 'cycleLabel', width: 8 },
          { header: 'Winner', key: 'winnerName', width: 20 },
          { header: 'Discount', key: 'discountFmt', excelKey: 'discountNum', align: 'right', width: 14 },
          { header: 'Commission', key: 'commFmt', excelKey: 'commNum', align: 'right', width: 14 },
          { header: 'Dividend Pool', key: 'poolFmt', excelKey: 'poolNum', align: 'right', width: 15 },
          { header: 'Per Member', key: 'perMemFmt', excelKey: 'perMemNum', align: 'right', width: 14 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows: auctionReport.rows.map((r) => ({
          auctionId: r.auctionId,
          groupName: r.groupName,
          cycleLabel: `C${r.cycleNumber}`,
          winnerName: r.winnerName,
          discountFmt: formatPdfCurrency(r.winningBidDiscount),
          discountNum: r.winningBidDiscount,
          commFmt: formatPdfCurrency(r.commissionAmount),
          commNum: r.commissionAmount,
          poolFmt: formatPdfCurrency(r.dividendPool),
          poolNum: r.dividendPool,
          perMemFmt: formatPdfCurrency(r.perMemberAllocation),
          perMemNum: r.perMemberAllocation,
          status: r.status,
        })),
        totalsRow: {
          auctionId: 'TOTAL',
          groupName: `${auctionReport.summary.totalAuctions} auction(s)`,
          cycleLabel: '',
          winnerName: '',
          discountFmt: formatPdfCurrency(auctionReport.summary.totalDiscount),
          discountNum: auctionReport.summary.totalDiscount,
          commFmt: formatPdfCurrency(auctionReport.summary.totalCommission),
          commNum: auctionReport.summary.totalCommission,
          poolFmt: formatPdfCurrency(auctionReport.summary.totalDividendPool),
          poolNum: auctionReport.summary.totalDividendPool,
          perMemFmt: '',
          perMemNum: '',
          status: '',
        },
      };
    }

    if (activeTab === 'payout') {
      return {
        organizationName: orgName,
        sheetName: 'Payout Report',
        title: 'Payout Disbursement Report',
        subtitle: 'Segregated pending, approved, disbursed, and failed payouts',
        generatedAt,
        filename: `chitmanager-payout-report-${generatedAt}`,
        metadataPairs: [
          ['Group Filter', payGroupId === 'all' ? 'All Groups' : payGroupId],
          ['Status Filter', payStatus],
          ['Pending', formatPdfCurrency(payoutReport.summary.pendingTotal)],
          ['Approved', formatPdfCurrency(payoutReport.summary.approvedTotal)],
          ['Disbursed', formatPdfCurrency(payoutReport.summary.disbursedTotal)],
          ['Failed', formatPdfCurrency(payoutReport.summary.failedTotal)],
        ],
        columns: [
          { header: 'Payout ID', key: 'id', width: 14 },
          { header: 'Recipient', key: 'recipientName', width: 20 },
          { header: 'Group', key: 'groupName', width: 20 },
          { header: 'Cycle', key: 'cycleLabel', width: 8 },
          { header: 'Gross', key: 'grossFmt', excelKey: 'grossNum', align: 'right', width: 14 },
          { header: 'Deductions', key: 'dedFmt', excelKey: 'dedNum', align: 'right', width: 14 },
          { header: 'Net Payable', key: 'netFmt', excelKey: 'netNum', align: 'right', width: 15 },
          { header: 'Method / Ref', key: 'methodRef', width: 20 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows: payoutReport.rows.map((r) => ({
          id: r.id,
          recipientName: r.recipientName,
          groupName: r.groupName,
          cycleLabel: `C${r.cycleNumber}`,
          grossFmt: formatPdfCurrency(r.grossAmount),
          grossNum: r.grossAmount,
          dedFmt: formatPdfCurrency(r.deductions),
          dedNum: r.deductions,
          netFmt: formatPdfCurrency(r.netPayableAmount),
          netNum: r.netPayableAmount,
          methodRef: r.referenceNumber ? `${r.paymentMethod} (${r.referenceNumber})` : r.paymentMethod || 'Pending',
          status: r.status,
        })),
        totalsRow: {
          id: 'TOTAL',
          recipientName: `${payoutReport.summary.totalCount} payout(s)`,
          groupName: '',
          cycleLabel: '',
          grossFmt: '',
          grossNum: '',
          dedFmt: '',
          dedNum: '',
          netFmt: formatPdfCurrency(
            payoutReport.rows.reduce((s, r) => s + r.netPayableAmount, 0)
          ),
          netNum: payoutReport.rows.reduce((s, r) => s + r.netPayableAmount, 0),
          methodRef: '',
          status: '',
        },
      };
    }

    if (activeTab === 'initial') {
      return {
        organizationName: orgName,
        sheetName: 'Initial Payment Report',
        title: 'Initial Payment Obligations Report',
        subtitle: 'Tracks configured accounting treatments without double-counting',
        generatedAt,
        filename: `chitmanager-initial-payment-report-${generatedAt}`,
        metadataPairs: [
          ['Group Filter', initGroupId === 'all' ? 'All Groups' : initGroupId],
          ['Treatment Filter', initTreatment],
          ['Expected', formatPdfCurrency(initialReport.summary.expected)],
          ['Allocated', formatPdfCurrency(initialReport.summary.allocated)],
          ['Outstanding', formatPdfCurrency(initialReport.summary.outstanding)],
        ],
        columns: [
          { header: 'Obligation ID', key: 'id', width: 16 },
          { header: 'Member', key: 'memberName', width: 20 },
          { header: 'Group', key: 'groupName', width: 22 },
          { header: 'Policy', key: 'initialMode', width: 12 },
          { header: 'Treatment', key: 'treatmentLabel', width: 22 },
          { header: 'Expected', key: 'expectedFmt', excelKey: 'expectedNum', align: 'right', width: 14 },
          { header: 'Allocated', key: 'allocatedFmt', excelKey: 'allocatedNum', align: 'right', width: 14 },
          { header: 'Outstanding', key: 'remFmt', excelKey: 'remNum', align: 'right', width: 14 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows: initialReport.rows.map((r) => ({
          id: r.id,
          memberName: r.memberName,
          groupName: r.groupName,
          initialMode: r.initialMode || 'mandatory',
          treatmentLabel: String(r.accountingTreatment || '').replace(/_/g, ' '),
          expectedFmt: formatPdfCurrency(r.expectedAmount),
          expectedNum: r.expectedAmount,
          allocatedFmt: formatPdfCurrency(r.allocatedAmount),
          allocatedNum: r.allocatedAmount,
          remFmt: formatPdfCurrency(r.remainingBalance),
          remNum: r.remainingBalance,
          status: r.status,
        })),
        totalsRow: {
          id: 'TOTAL',
          memberName: `${initialReport.summary.totalCount} record(s)`,
          groupName: '',
          initialMode: '',
          treatmentLabel: '',
          expectedFmt: formatPdfCurrency(initialReport.summary.expected),
          expectedNum: initialReport.summary.expected,
          allocatedFmt: formatPdfCurrency(initialReport.summary.allocated),
          allocatedNum: initialReport.summary.allocated,
          remFmt: formatPdfCurrency(initialReport.summary.outstanding),
          remNum: initialReport.summary.outstanding,
          status: '',
        },
      };
    }

    if (activeTab === 'notifications') {
      return {
        organizationName: orgName,
        sheetName: 'Notification Activity',
        title: 'Notification Activity Report (Simulated Mode)',
        subtitle: 'Mock notification delivery queue — real SMS/WhatsApp provider integration begins in Phase 9',
        generatedAt,
        filename: `chitmanager-notification-report-${generatedAt}`,
        metadataPairs: [
          ['Channel', ntfChannel],
          ['Status', ntfStatus],
          ['Total Entries', String(notificationReport.summary.totalCount)],
          ['Simulated Delivered', String(notificationReport.summary.simulatedDeliveredCount)],
          ['Failed', String(notificationReport.summary.failedCount)],
        ],
        columns: [
          { header: 'Notification ID', key: 'id', width: 16 },
          { header: 'Recipient', key: 'recipientName', width: 20 },
          { header: 'Category', key: 'category', width: 18 },
          { header: 'Channel', key: 'channel', width: 12 },
          { header: 'Delivery Mode', key: 'simulatedLabel', width: 20 },
          { header: 'Status', key: 'status', width: 16 },
          { header: 'Retries', key: 'retryCount', align: 'right', width: 10 },
          { header: 'Created Date', key: 'createdDate', width: 14 },
        ],
        rows: notificationReport.rows.map((r) => ({
          id: r.id,
          recipientName: r.recipientName,
          category: r.category,
          channel: r.channel,
          simulatedLabel: r.simulatedLabel,
          status: r.status,
          retryCount: r.retryCount || 0,
          createdDate: String(r.createdAt || '').slice(0, 10),
        })),
        totalsRow: null,
      };
    }

    // Reconciliation export
    return {
      organizationName: orgName,
      sheetName: 'Reconciliation Checks',
      title: 'Financial Consistency & Reconciliation Report',
      subtitle: 'Read-only invariant verification across schedules, allocations, reversals, payouts, and audits',
      generatedAt,
      filename: `chitmanager-reconciliation-${generatedAt}`,
      metadataPairs: [
        ['Passed Checks', `${reconciliation.summary.passedCount}/${reconciliation.summary.totalChecks}`],
        ['Warnings', String(reconciliation.summary.warningCount)],
        ['Failed', String(reconciliation.summary.failedCount)],
        ['Net Ledger Receipts', formatPdfCurrency(reconciliation.summary.netLedgerReceipts)],
      ],
      columns: [
        { header: 'Check ID', key: 'id', width: 12 },
        { header: 'Invariant Name', key: 'name', width: 32 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Discrepancies', key: 'discrepancyCount', align: 'right', width: 14 },
        { header: 'Explanation', key: 'explanation', width: 42 },
      ],
      rows: reconciliation.checks.map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status.toUpperCase(),
        discrepancyCount: c.discrepancyCount,
        explanation: c.explanation,
      })),
      totalsRow: null,
    };
  }, [
    activeTab,
    aucGroupId,
    aucStatus,
    auctionReport,
    colGroupId,
    colMonth,
    colStatus,
    colYear,
    collectionReport,
    groupReport,
    grpFilterId,
    initGroupId,
    initTreatment,
    initialReport,
    memberStatement,
    notificationReport,
    ntfChannel,
    ntfStatus,
    payGroupId,
    payStatus,
    payoutReport,
    reconciliation,
    referenceDate,
    settings?.organization?.organizationName,
    stmtDateFrom,
    stmtDateTo,
  ]);

  async function handleExport(kind) {
    if (!activeExportConfig) return;
    setExportingType(kind);
    try {
      if (kind === 'pdf') {
        await exportReportToPdf(activeExportConfig);
        addToast({
          title: 'PDF report downloaded',
          description: `${activeExportConfig.filename}.pdf (${activeExportConfig.rows.length} rows)`,
          variant: 'success',
        });
      } else {
        await exportReportToExcel(activeExportConfig);
        addToast({
          title: 'Excel workbook downloaded',
          description: `${activeExportConfig.filename}.xlsx (${activeExportConfig.rows.length} rows)`,
          variant: 'success',
        });
      }
    } catch (err) {
      addToast({
        title: 'Export failed',
        description: err.message || 'Could not generate export file.',
        variant: 'danger',
      });
    } finally {
      setExportingType(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Active Export Bar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Financial reports & reconciliation
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Filter operational reports, verify cross-ledger consistency, and export real PDF or
            Excel (.xlsx) files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            leftIcon={FileText}
            loading={exportingType === 'pdf'}
            disabled={!activeExportConfig || exportingType !== null}
            onClick={() => handleExport('pdf')}
          >
            Export PDF
          </Button>
          <Button
            variant="primary"
            leftIcon={FileSpreadsheet}
            loading={exportingType === 'excel'}
            disabled={!activeExportConfig || exportingType !== null}
            onClick={() => handleExport('excel')}
          >
            Export Excel (.xlsx)
          </Button>
        </div>
      </div>

      {/* Report Category Tabs */}
      <div
        role="tablist"
        aria-label="Financial report categories"
        className="flex flex-wrap gap-1.5 rounded-card border border-border bg-surface p-1.5"
      >
        {REPORT_TABS.map((tab) => {
          const isRecon = tab.id === 'reconciliation';
          const reconAttention =
            isRecon &&
            (reconciliation.summary.failedCount > 0 || reconciliation.summary.warningCount > 0);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-medium transition-colors',
                activeTab === tab.id
                  ? 'bg-sidebar text-white'
                  : 'text-ink-secondary hover:bg-canvas hover:text-ink-primary'
              )}
            >
              <span>{tab.label}</span>
              {reconAttention ? (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-warning px-1 text-[10px] font-semibold text-white">
                  {reconciliation.summary.failedCount + reconciliation.summary.warningCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* A. COLLECTION REPORT */}
      {activeTab === 'collection' ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Select
                label="Month"
                value={colMonth}
                onChange={(e) => setColMonth(e.target.value)}
                options={monthOptions}
              />
              <Select
                label="Year"
                value={colYear}
                onChange={(e) => setColYear(e.target.value)}
                options={[
                  { value: 'all', label: 'All years' },
                  { value: '2026', label: '2026' },
                ]}
              />
              <Select
                label="Chit group"
                value={colGroupId}
                onChange={(e) => setColGroupId(e.target.value)}
                options={[
                  { value: 'all', label: 'All groups' },
                  ...groups.map((g) => ({ value: g.id, label: g.name })),
                ]}
              />
              <Select
                label="Member"
                value={colMemberId}
                onChange={(e) => setColMemberId(e.target.value)}
                options={[
                  { value: 'all', label: 'All members' },
                  ...members.map((m) => ({ value: m.id, label: `${m.fullName} (${m.id})` })),
                ]}
              />
              <Select
                label="Status"
                value={colStatus}
                onChange={(e) => setColStatus(e.target.value)}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'paid', label: 'Paid' },
                  { value: 'partial', label: 'Partial' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'overdue', label: 'Overdue' },
                  { value: 'upcoming', label: 'Upcoming' },
                ]}
              />
              <Input
                label="From date"
                type="date"
                value={colDateFrom}
                onChange={(e) => setColDateFrom(e.target.value)}
              />
              <Input
                label="To date"
                type="date"
                value={colDateTo}
                onChange={(e) => setColDateTo(e.target.value)}
              />
              <div className="flex items-end">
                <Button
                  size="md"
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    setColMonth('all');
                    setColYear('2026');
                    setColGroupId('all');
                    setColMemberId('all');
                    setColStatus('all');
                    setColDateFrom('');
                    setColDateTo('');
                  }}
                >
                  Reset filters
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Expected collections"
              value={formatCurrency(collectionReport.summary.expected)}
              comparison={`${collectionReport.summary.rowCount} installment obligation(s)`}
            />
            <MetricCard
              label="Actual collected"
              value={formatCurrency(collectionReport.summary.collected)}
              comparison={`${collectionReport.summary.recoveryPct}% collection recovery`}
              tone="success"
            />
            <MetricCard
              label="Outstanding balance"
              value={formatCurrency(collectionReport.summary.outstanding)}
              comparison={`${collectionReport.summary.paidCount} paid · ${collectionReport.summary.partialCount} partial`}
              tone="warning"
            />
            <MetricCard
              label="Overdue amount"
              value={formatCurrency(collectionReport.summary.overdue)}
              comparison={
                collectionReport.summary.overdue > 0
                  ? 'Requires follow-up reminders'
                  : 'No overdue installments'
              }
              tone={collectionReport.summary.overdue > 0 ? 'danger' : 'success'}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Installment collection breakdown</CardTitle>
              <CardDescription>
                Values match active filters and exported PDF/Excel outputs
              </CardDescription>
            </CardHeader>
            <DataTable
              columns={[
                {
                  key: 'id',
                  header: 'Installment ID',
                  render: (r) => <span className="font-mono text-xs">{r.id}</span>,
                },
                { key: 'memberName', header: 'Member' },
                {
                  key: 'groupName',
                  header: 'Group & cycle',
                  render: (r) => `${r.groupName} · C${r.cycleNumber}`,
                },
                {
                  key: 'dueDate',
                  header: 'Due date',
                  render: (r) => formatDate(r.dueDate),
                },
                {
                  key: 'expectedAmount',
                  header: 'Expected',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.expectedAmount)}</span>
                  ),
                },
                {
                  key: 'allocatedAmount',
                  header: 'Collected',
                  align: 'right',
                  render: (r) => (
                    <span className="font-medium text-[#116B49] tabular-nums">
                      {formatCurrency(r.allocatedAmount)}
                    </span>
                  ),
                },
                {
                  key: 'remainingBalance',
                  header: 'Remaining',
                  align: 'right',
                  render: (r) => (
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(r.remainingBalance)}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.status} />,
                },
              ]}
              data={collectionReport.rows}
              emptyTitle="No installments match selected filters"
              emptyDescription="Broaden the month, group, or status filters."
            />
          </Card>
        </div>
      ) : null}

      {/* B. MEMBER STATEMENT */}
      {activeTab === 'member' ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <Select
                label="Select member"
                value={stmtMemberId}
                onChange={(e) => setStmtMemberId(e.target.value)}
                options={members.map((m) => ({
                  value: m.id,
                  label: `${m.fullName} (${m.id}) — ${m.phone}`,
                }))}
              />
              <Input
                label="Statement from date"
                type="date"
                value={stmtDateFrom}
                onChange={(e) => setStmtDateFrom(e.target.value)}
              />
              <Input
                label="Statement to date"
                type="date"
                value={stmtDateTo}
                onChange={(e) => setStmtDateTo(e.target.value)}
              />
            </CardContent>
          </Card>

          {memberStatement ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  label="Opening balance"
                  value={formatCurrency(memberStatement.openingBalance)}
                  comparison={
                    stmtDateFrom ? `Prior to ${stmtDateFrom}` : 'Full-history opening (₹0)'
                  }
                />
                <MetricCard
                  label="Period charges"
                  value={formatCurrency(memberStatement.periodCharges)}
                  comparison={`${memberStatement.installmentObligations.length} installments · ${memberStatement.initialObligations.length} initial`}
                />
                <MetricCard
                  label="Period net payments"
                  value={formatCurrency(memberStatement.periodNetPayments)}
                  comparison={`${memberStatement.transactions.length} txns (${memberStatement.reversals.length} reversals)`}
                  tone="success"
                />
                <MetricCard
                  label="Closing outstanding"
                  value={formatCurrency(memberStatement.closingBalance)}
                  comparison={`${memberStatement.participatingGroups.length} enrolled group(s)`}
                  tone={memberStatement.closingBalance > 0 ? 'warning' : 'success'}
                />
              </div>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Obligations (Installments & initial)</CardTitle>
                    <CardDescription>
                      {memberStatement.member.fullName} · {memberStatement.member.phone}
                    </CardDescription>
                  </CardHeader>
                  <DataTable
                    columns={[
                      {
                        key: 'id',
                        header: 'Obligation',
                        render: (r) => (
                          <div>
                            <p className="font-mono text-xs">{r.id}</p>
                            <p className="text-[11px] text-ink-secondary">{r.groupName}</p>
                          </div>
                        ),
                      },
                      {
                        key: 'dueDate',
                        header: 'Due',
                        render: (r) => formatDate(r.dueDate),
                      },
                      {
                        key: 'expectedAmount',
                        header: 'Expected',
                        align: 'right',
                        render: (r) => (
                          <span className="tabular-nums">{formatCurrency(r.expectedAmount)}</span>
                        ),
                      },
                      {
                        key: 'remainingBalance',
                        header: 'Remaining',
                        align: 'right',
                        render: (r) => (
                          <span className="font-semibold tabular-nums">
                            {formatCurrency(r.remainingBalance)}
                          </span>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (r) => <StatusBadge status={r.status} />,
                      },
                    ]}
                    data={[
                      ...memberStatement.installmentObligations,
                      ...memberStatement.initialObligations,
                    ]}
                    emptyTitle="No obligations in date window"
                    emptyDescription="Adjust the date range filters to see all obligations."
                  />
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Receipts, reversals & payouts</CardTitle>
                    <CardDescription>
                      Net ledger history plus {memberStatement.dividends.length} group dividend(s)
                    </CardDescription>
                  </CardHeader>
                  <DataTable
                    columns={[
                      {
                        key: 'receiptNumber',
                        header: 'Receipt / Ref',
                        render: (r) => (
                          <div>
                            <p className="font-mono text-xs font-medium">{r.receiptNumber}</p>
                            <p className="text-[11px] text-ink-secondary">
                              {r.transactionType === 'reversal' ? 'Reversal' : r.paymentMethod}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'paymentDate',
                        header: 'Date',
                        render: (r) => formatDate(r.paymentDate || r.receivedAt),
                      },
                      {
                        key: 'amount',
                        header: 'Amount',
                        align: 'right',
                        render: (r) => (
                          <span
                            className={cn(
                              'font-semibold tabular-nums',
                              r.transactionType === 'reversal' && 'text-status-danger'
                            )}
                          >
                            {r.transactionType === 'reversal' ? '-' : ''}
                            {formatCurrency(r.amount)}
                          </span>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (r) => (
                          <StatusBadge
                            status={r.transactionType === 'reversal' ? 'reversed' : r.status}
                          />
                        ),
                      },
                    ]}
                    data={memberStatement.transactions}
                    emptyTitle="No transactions in date window"
                    emptyDescription="No receipts or reversals recorded in this date period."
                  />
                </Card>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {/* C. GROUP FINANCIAL REPORT */}
      {activeTab === 'group' ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="flex flex-wrap items-end justify-between gap-4">
              <div className="w-full sm:w-80">
                <Select
                  label="Filter chit group"
                  value={grpFilterId}
                  onChange={(e) => setGrpFilterId(e.target.value)}
                  options={[
                    { value: 'all', label: 'All chit groups (Auction & Friendship)' },
                    ...groups.map((g) => ({ value: g.id, label: `${g.name} (${g.type} Chit)` })),
                  ]}
                />
              </div>
              <p className="text-xs text-ink-secondary">
                Auction Chit and Friendship Chit operational columns are separated explicitly to
                prevent formula mixing.
              </p>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Groups covered"
              value={String(groupReport.summary.groupCount)}
              comparison="Active & draft groups"
            />
            <MetricCard
              label="Expected collections"
              value={formatCurrency(groupReport.summary.expectedCollections)}
              comparison="Across scheduled installments"
            />
            <MetricCard
              label="Actual collections"
              value={formatCurrency(groupReport.summary.actualCollections)}
              comparison="Allocated valid cash receipts"
              tone="success"
            />
            <MetricCard
              label="Disbursed payouts"
              value={formatCurrency(groupReport.summary.disbursedPayoutTotal)}
              comparison={`Outstanding dues: ${formatCurrency(
                groupReport.summary.outstandingObligations
              )}`}
              tone="neutral"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Group financial summary</CardTitle>
              <CardDescription>
                Side-by-side collection recovery, cycle status, dividends, and payouts
              </CardDescription>
            </CardHeader>
            <DataTable
              columns={[
                {
                  key: 'group',
                  header: 'Group',
                  render: (r) => (
                    <div>
                      <p className="font-medium text-ink-primary">{r.group.name}</p>
                      <p className="text-[11px] text-ink-secondary">
                        {r.group.type} Chit · {r.assignedMembers}/{r.group.memberCount} members
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'expectedCollections',
                  header: 'Expected',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.expectedCollections)}</span>
                  ),
                },
                {
                  key: 'actualCollections',
                  header: 'Collected',
                  align: 'right',
                  render: (r) => (
                    <span className="font-medium text-[#116B49] tabular-nums">
                      {formatCurrency(r.actualCollections)}
                    </span>
                  ),
                },
                {
                  key: 'outstandingObligations',
                  header: 'Outstanding',
                  align: 'right',
                  render: (r) => (
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(r.outstandingObligations)}
                    </span>
                  ),
                },
                {
                  key: 'recoveryPct',
                  header: 'Recovery',
                  align: 'right',
                  render: (r) => <span className="tabular-nums">{r.recoveryPct}%</span>,
                },
                {
                  key: 'cycleModel',
                  header: 'Cycle & dividend / recipient model',
                  render: (r) =>
                    r.group.type === 'Auction' ? (
                      <div className="text-xs">
                        <p>{r.completedAuctionsCount} completed auction(s)</p>
                        <p className="text-[11px] text-ink-secondary">
                          Dividend pool: {formatCurrency(r.totalDividendPool)}
                        </p>
                      </div>
                    ) : (
                      <div className="text-xs">
                        <p>{r.designatedRecipientsCount} designated recipient(s)</p>
                        <p className="text-[11px] text-ink-secondary">Fixed cycle (No auction)</p>
                      </div>
                    ),
                },
                {
                  key: 'disbursedPayoutTotal',
                  header: 'Disbursed / Pending payouts',
                  align: 'right',
                  render: (r) => (
                    <div className="text-xs tabular-nums">
                      <p className="font-medium text-ink-primary">
                        {formatCurrency(r.disbursedPayoutTotal)}
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        Pending: {formatCurrency(r.pendingPayoutTotal)}
                      </p>
                    </div>
                  ),
                },
              ]}
              data={groupReport.rows}
              emptyTitle="No chit groups found"
              emptyDescription="Select All groups or adjust your group filter."
            />
          </Card>
        </div>
      ) : null}

      {/* D. AUCTION & DIVIDEND REPORT */}
      {activeTab === 'auction' ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Auction Chit group"
                value={aucGroupId}
                onChange={(e) => setAucGroupId(e.target.value)}
                options={[
                  { value: 'all', label: 'All Auction Chit groups' },
                  ...groups
                    .filter((g) => g.type === 'Auction')
                    .map((g) => ({ value: g.id, label: g.name })),
                ]}
              />
              <Select
                label="Auction status"
                value={aucStatus}
                onChange={(e) => setAucStatus(e.target.value)}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'completed', label: 'Completed' },
                  { value: 'open', label: 'Open' },
                  { value: 'scheduled', label: 'Scheduled' },
                  { value: 'cancelled', label: 'Cancelled' },
                ]}
              />
            </CardContent>
          </Card>

          <div className="flex items-start gap-2.5 rounded-card border border-border bg-surface px-4 py-3 text-xs text-ink-secondary">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
            <span>
              Historical finalized auctions render strictly from their saved{' '}
              <span className="font-mono text-ink-primary">calculationSnapshot</span> so later edits
              to group rules never alter historical dividend math.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Auctions listed"
              value={String(auctionReport.summary.totalAuctions)}
              comparison="Snapshot-backed rows"
            />
            <MetricCard
              label="Total winning discounts"
              value={formatCurrency(auctionReport.summary.totalDiscount)}
              comparison="Cumulative bid discount"
            />
            <MetricCard
              label="Organizer commission"
              value={formatCurrency(auctionReport.summary.totalCommission)}
              comparison="Per saved calculation snapshots"
            />
            <MetricCard
              label="Net dividend pool"
              value={formatCurrency(auctionReport.summary.totalDividendPool)}
              comparison="Allocated to eligible members"
              tone="success"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Auction & dividend breakdown</CardTitle>
              <CardDescription>
                Shows saved discount, commission, pool, per-member allocation, remainder, and
                corrections
              </CardDescription>
            </CardHeader>
            <DataTable
              columns={[
                {
                  key: 'auctionId',
                  header: 'Auction / Group',
                  render: (r) => (
                    <div>
                      <p className="font-mono text-xs font-medium">{r.auctionId}</p>
                      <p className="text-[11px] text-ink-secondary">
                        {r.groupName} · C{r.cycleNumber}
                      </p>
                    </div>
                  ),
                },
                { key: 'winnerName', header: 'Winner' },
                {
                  key: 'winningBidDiscount',
                  header: 'Discount',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.winningBidDiscount)}</span>
                  ),
                },
                {
                  key: 'commissionAmount',
                  header: 'Commission',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.commissionAmount)}</span>
                  ),
                },
                {
                  key: 'dividendPool',
                  header: 'Dividend pool',
                  align: 'right',
                  render: (r) => (
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(r.dividendPool)}
                    </span>
                  ),
                },
                {
                  key: 'perMemberAllocation',
                  header: 'Per member',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.perMemberAllocation)}</span>
                  ),
                },
                {
                  key: 'remainderAmount',
                  header: 'Remainder',
                  align: 'right',
                  render: (r) => (
                    <span className="text-xs text-ink-secondary tabular-nums">
                      {formatCurrency(r.remainderAmount)} ({r.remainderHandling})
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => (
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={r.status} />
                      {r.correctionCount > 0 ? (
                        <span className="text-[11px] font-medium text-[#8F6210]">
                          ({r.correctionCount} corr.)
                        </span>
                      ) : null}
                    </div>
                  ),
                },
              ]}
              data={auctionReport.rows}
              emptyTitle="No auctions match filter"
              emptyDescription="Try selecting All Auction Chit groups or All statuses."
            />
          </Card>
        </div>
      ) : null}

      {/* E. PAYOUT REPORT */}
      {activeTab === 'payout' ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Chit group"
                value={payGroupId}
                onChange={(e) => setPayGroupId(e.target.value)}
                options={[
                  { value: 'all', label: 'All groups' },
                  ...groups.map((g) => ({ value: g.id, label: g.name })),
                ]}
              />
              <Select
                label="Payout status"
                value={payStatus}
                onChange={(e) => setPayStatus(e.target.value)}
                options={[
                  { value: 'all', label: 'All payout statuses' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'approved', label: 'Approved' },
                  { value: 'disbursed', label: 'Disbursed' },
                  { value: 'failed', label: 'Failed' },
                ]}
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Pending payout total"
              value={formatCurrency(payoutReport.summary.pendingTotal)}
              comparison="Awaiting organizer approval"
              tone="warning"
            />
            <MetricCard
              label="Approved (not disbursed)"
              value={formatCurrency(payoutReport.summary.approvedTotal)}
              comparison="Approved for release"
              tone="neutral"
            />
            <MetricCard
              label="Confirmed disbursed"
              value={formatCurrency(payoutReport.summary.disbursedTotal)}
              comparison="Actual disbursement confirmed"
              tone="success"
            />
            <MetricCard
              label="Failed payouts"
              value={formatCurrency(payoutReport.summary.failedTotal)}
              comparison="Retained for traceable retry"
              tone={payoutReport.summary.failedTotal > 0 ? 'danger' : 'neutral'}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Payout register</CardTitle>
              <CardDescription>
                Separates gross value, deductions, net payable, disbursement confirmation, and
                retry history
              </CardDescription>
            </CardHeader>
            <DataTable
              columns={[
                {
                  key: 'id',
                  header: 'Payout ID',
                  render: (r) => <span className="font-mono text-xs">{r.id}</span>,
                },
                {
                  key: 'recipientName',
                  header: 'Recipient & group',
                  render: (r) => (
                    <div>
                      <p className="font-medium text-ink-primary">{r.recipientName}</p>
                      <p className="text-[11px] text-ink-secondary">
                        {r.groupName} · Cycle {r.cycleNumber}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'grossAmount',
                  header: 'Gross',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.grossAmount)}</span>
                  ),
                },
                {
                  key: 'deductions',
                  header: 'Deductions',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.deductions)}</span>
                  ),
                },
                {
                  key: 'netPayableAmount',
                  header: 'Net payable',
                  align: 'right',
                  render: (r) => (
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(r.netPayableAmount)}
                    </span>
                  ),
                },
                {
                  key: 'disbursement',
                  header: 'Disbursement ref / Attempts',
                  render: (r) => (
                    <div className="text-xs">
                      <p>
                        {r.referenceNumber
                          ? `${r.paymentMethod} · ${r.referenceNumber}`
                          : r.payoutDate || 'Not disbursed'}
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        {r.attemptCount} history event(s)
                        {r.failedAttempts > 0 ? ` · ${r.failedAttempts} failed` : ''}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.status} />,
                },
              ]}
              data={payoutReport.rows}
              emptyTitle="No payouts match filter"
              emptyDescription="Adjust group or status filter."
            />
          </Card>
        </div>
      ) : null}

      {/* F. INITIAL PAYMENT REPORT */}
      {activeTab === 'initial' ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Chit group"
                value={initGroupId}
                onChange={(e) => setInitGroupId(e.target.value)}
                options={[
                  { value: 'all', label: 'All groups' },
                  ...groups.map((g) => ({ value: g.id, label: g.name })),
                ]}
              />
              <Select
                label="Accounting treatment"
                value={initTreatment}
                onChange={(e) => setInitTreatment(e.target.value)}
                options={[
                  { value: 'all', label: 'All treatments' },
                  { value: 'refundable', label: 'Refundable' },
                  { value: 'adjustable', label: 'Adjustable' },
                  { value: 'separate_charge', label: 'Separate charge' },
                  {
                    value: 'included_in_first_installment',
                    label: 'Included in 1st installment',
                  },
                ]}
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <MetricCard
              label="Total initial expected"
              value={formatCurrency(initialReport.summary.expected)}
              comparison={`${initialReport.summary.totalCount} obligation(s)`}
            />
            <MetricCard
              label="Allocated amount"
              value={formatCurrency(initialReport.summary.allocated)}
              comparison="Valid receipt allocations"
              tone="success"
            />
            <MetricCard
              label="Remaining balance"
              value={formatCurrency(initialReport.summary.outstanding)}
              comparison="Anti-double-counting preserved"
              tone={initialReport.summary.outstanding > 0 ? 'warning' : 'success'}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Initial payment obligations</CardTitle>
              <CardDescription>
                Separated from monthly installment schedules to prevent double-counting
              </CardDescription>
            </CardHeader>
            <DataTable
              columns={[
                {
                  key: 'id',
                  header: 'Obligation ID',
                  render: (r) => <span className="font-mono text-xs">{r.id}</span>,
                },
                { key: 'memberName', header: 'Member' },
                { key: 'groupName', header: 'Group' },
                {
                  key: 'accountingTreatment',
                  header: 'Treatment',
                  render: (r) => (
                    <span className="capitalize">
                      {String(r.accountingTreatment || '').replace(/_/g, ' ')}
                    </span>
                  ),
                },
                {
                  key: 'expectedAmount',
                  header: 'Expected',
                  align: 'right',
                  render: (r) => (
                    <span className="tabular-nums">{formatCurrency(r.expectedAmount)}</span>
                  ),
                },
                {
                  key: 'allocatedAmount',
                  header: 'Allocated',
                  align: 'right',
                  render: (r) => (
                    <span className="font-medium text-[#116B49] tabular-nums">
                      {formatCurrency(r.allocatedAmount)}
                    </span>
                  ),
                },
                {
                  key: 'remainingBalance',
                  header: 'Outstanding',
                  align: 'right',
                  render: (r) => (
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(r.remainingBalance)}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.status} />,
                },
              ]}
              data={initialReport.rows}
              emptyTitle="No initial payment obligations"
              emptyDescription="No records match the selected group or accounting treatment."
            />
          </Card>
        </div>
      ) : null}

      {/* G. NOTIFICATION ACTIVITY REPORT */}
      {activeTab === 'notifications' ? (
        <div className="space-y-5">
          <div className="flex items-start gap-2.5 rounded-card border border-[#F3DFB5] bg-status-warning-bg px-4 py-3 text-xs text-[#8F6210]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <p className="leading-4">
              <span className="font-semibold">Simulated Notification Report (Mock Mode):</span>{' '}
              All delivery counts reflect simulated frontend queue statuses only. Live MSG91 SMS and
              WhatsApp Business dispatch begins in Phase 9.
            </p>
          </div>

          <Card>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Channel"
                value={ntfChannel}
                onChange={(e) => setNtfChannel(e.target.value)}
                options={[
                  { value: 'all', label: 'All channels (SMS & WhatsApp)' },
                  { value: 'SMS', label: 'SMS' },
                  { value: 'WhatsApp', label: 'WhatsApp' },
                ]}
              />
              <Select
                label="Simulated status"
                value={ntfStatus}
                onChange={(e) => setNtfStatus(e.target.value)}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'queued', label: 'Queued' },
                  { value: 'processing', label: 'Processing' },
                  { value: 'sent_simulated', label: 'Sent (Simulated)' },
                  { value: 'delivered_simulated', label: 'Delivered (Simulated)' },
                  { value: 'failed', label: 'Failed' },
                  { value: 'cancelled', label: 'Cancelled' },
                ]}
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Total queued notices"
              value={String(notificationReport.summary.totalCount)}
              comparison="Mock mode queue"
            />
            <MetricCard
              label="Simulated sent/delivered"
              value={String(notificationReport.summary.simulatedDeliveredCount)}
              comparison="Not dispatched via gateway"
              tone="success"
            />
            <MetricCard
              label="Failed attempts"
              value={String(notificationReport.summary.failedCount)}
              comparison="Eligible for retry"
              tone={notificationReport.summary.failedCount > 0 ? 'danger' : 'neutral'}
            />
            <MetricCard
              label="Cancelled notices"
              value={String(notificationReport.summary.cancelledCount)}
              comparison="Cancelled before send"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Notification queue log</CardTitle>
              <CardDescription>
                Channels, retry counts, failure reasons, and simulated status indicators
              </CardDescription>
            </CardHeader>
            <DataTable
              columns={[
                {
                  key: 'id',
                  header: 'ID & Mode',
                  render: (r) => (
                    <div>
                      <p className="font-mono text-xs">{r.id}</p>
                      <p className="text-[11px] text-ink-secondary">{r.simulatedLabel}</p>
                    </div>
                  ),
                },
                {
                  key: 'recipientName',
                  header: 'Recipient',
                  render: (r) => (
                    <div>
                      <p className="font-medium text-ink-primary">{r.recipientName}</p>
                      <p className="font-mono text-[11px] text-ink-secondary">{r.phone}</p>
                    </div>
                  ),
                },
                { key: 'category', header: 'Category' },
                { key: 'channel', header: 'Channel' },
                {
                  key: 'retryCount',
                  header: 'Retries',
                  align: 'right',
                  render: (r) => <span className="tabular-nums">{r.retryCount || 0}</span>,
                },
                {
                  key: 'failureReason',
                  header: 'Failure / Notes',
                  render: (r) => (
                    <span className="text-xs text-ink-secondary">{r.failureReason || '—'}</span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.status} />,
                },
              ]}
              data={notificationReport.rows}
              emptyTitle="No notification records match filters"
              emptyDescription="Adjust channel or status filters."
            />
          </Card>
        </div>
      ) : null}

      {/* H. FINANCIAL RECONCILIATION */}
      {activeTab === 'reconciliation' ? (
        <div className="space-y-5">
          <div className="flex items-start gap-2.5 rounded-card border border-border bg-surface px-4 py-3 text-xs text-ink-secondary">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
            <p className="leading-4">
              <span className="font-semibold text-ink-primary">
                Non-destructive financial verification:
              </span>{' '}
              Reconciliation checks inspect ledger totals, reversal bounds, obligation balances,
              duplicate schedules, calculation snapshots, payout confirmations, receipt uniqueness,
              and audit references. Discrepancies are flagged for authorized manual correction and are
              never silently auto-repaired.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Checks passed"
              value={`${reconciliation.summary.passedCount} / ${reconciliation.summary.totalChecks}`}
              comparison="Ledger & snapshot invariants"
              tone={
                reconciliation.summary.failedCount === 0 &&
                reconciliation.summary.warningCount === 0
                  ? 'success'
                  : 'warning'
              }
            />
            <MetricCard
              label="Warnings"
              value={String(reconciliation.summary.warningCount)}
              comparison="Non-blocking notices"
              tone={reconciliation.summary.warningCount > 0 ? 'warning' : 'success'}
            />
            <MetricCard
              label="Failed invariants"
              value={String(reconciliation.summary.failedCount)}
              comparison="Require authorized correction"
              tone={reconciliation.summary.failedCount > 0 ? 'danger' : 'success'}
            />
            <MetricCard
              label="Net verified receipts"
              value={formatCurrency(reconciliation.summary.netLedgerReceipts)}
              comparison={`${reconciliation.summary.totalObligationsChecked} obligations checked`}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Cross-entity invariant checks</CardTitle>
              <CardDescription>
                Evaluated live across {reconciliation.summary.totalTransactionsChecked} transactions
                and {reconciliation.summary.totalObligationsChecked} obligations
              </CardDescription>
            </CardHeader>
            <DataTable
              columns={[
                {
                  key: 'id',
                  header: 'Check ID',
                  render: (c) => <span className="font-mono text-xs font-medium">{c.id}</span>,
                },
                {
                  key: 'name',
                  header: 'Invariant rule',
                  render: (c) => (
                    <div className="flex items-center gap-2">
                      {c.status === 'pass' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#116B49]" strokeWidth={1.5} />
                      ) : c.status === 'warning' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-[#8F6210]" strokeWidth={1.5} />
                      ) : (
                        <ShieldAlert className="h-4 w-4 shrink-0 text-status-danger" strokeWidth={1.5} />
                      )}
                      <span className="font-medium text-ink-primary">{c.name}</span>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Result',
                  render: (c) => (
                    <StatusBadge
                      status={
                        c.status === 'pass'
                          ? 'active'
                          : c.status === 'warning'
                            ? 'pending'
                            : 'failed'
                      }
                      label={
                        c.status === 'pass'
                          ? 'Passed'
                          : c.status === 'warning'
                            ? 'Warning'
                            : 'Failed'
                      }
                    />
                  ),
                },
                {
                  key: 'discrepancyCount',
                  header: 'Discrepancies',
                  align: 'right',
                  render: (c) => (
                    <span className="font-semibold tabular-nums">{c.discrepancyCount}</span>
                  ),
                },
                {
                  key: 'entityIds',
                  header: 'Affected entity IDs',
                  render: (c) =>
                    c.entityIds.length > 0 ? (
                      <span className="font-mono text-xs text-status-danger">
                        {c.entityIds.join(', ')}
                      </span>
                    ) : (
                      <span className="text-xs text-ink-secondary">None</span>
                    ),
                },
                {
                  key: 'explanation',
                  header: 'Details',
                  render: (c) => (
                    <span className="text-xs text-ink-secondary">{c.explanation}</span>
                  ),
                },
              ]}
              data={reconciliation.checks}
            />
          </Card>
        </div>
      ) : null}
    </div>
  );
}
