-- record_partial_payment stamped received payments with current_date, which is
-- the UTC date (the database runs in UTC), so a fee marked received between
-- 00:00 and 05:30 IST got the previous day. Same function, India date instead.
CREATE OR REPLACE FUNCTION public.record_partial_payment(p_transaction_id uuid, p_amount_received numeric, p_payment_method text DEFAULT NULL::text, p_receipt_path text DEFAULT NULL::text, p_idempotency_key uuid DEFAULT NULL::uuid)
 RETURNS transactions
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_transaction public.transactions;
  v_remaining numeric;
  v_result_id uuid;
begin
  if p_idempotency_key is not null then
    begin
      insert into public.payment_idempotency_keys (idempotency_key, transaction_id)
      values (p_idempotency_key, p_transaction_id);
    exception when unique_violation then
      select result_transaction_id into v_result_id
        from public.payment_idempotency_keys where idempotency_key = p_idempotency_key;
      if v_result_id is null then
        raise exception 'This payment is already being recorded — try again in a moment';
      end if;
      select * into v_transaction from public.transactions where id = v_result_id;
      return v_transaction;
    end;
  end if;

  select * into v_transaction from public.transactions where id = p_transaction_id for update;

  if v_transaction is null then
    raise exception 'Transaction not found';
  end if;

  if v_transaction.type <> 'income' or v_transaction.status <> 'pending' then
    raise exception 'Only a pending income transaction can be marked as received';
  end if;

  if p_amount_received is null or p_amount_received <= 0 or p_amount_received > v_transaction.amount then
    raise exception 'Amount received must be greater than 0 and no more than the pending amount';
  end if;

  v_remaining := v_transaction.amount - p_amount_received;

  if v_remaining = 0 then
    update public.transactions
       set status = 'completed',
           transaction_date = (now() at time zone 'Asia/Kolkata')::date,
           payment_method = coalesce(nullif(trim(p_payment_method), ''), payment_method),
           receipt_path = coalesce(p_receipt_path, receipt_path)
     where id = p_transaction_id;
    v_result_id := p_transaction_id;
  else
    update public.transactions set amount = v_remaining where id = p_transaction_id;

    insert into public.transactions (
      advocate_id, case_id, client_id, type, category, amount, currency, status,
      transaction_date, payment_method, reference_number, notes, receipt_path
    ) values (
      v_transaction.advocate_id, v_transaction.case_id, v_transaction.client_id, v_transaction.type,
      v_transaction.category, p_amount_received, v_transaction.currency, 'completed',
      (now() at time zone 'Asia/Kolkata')::date, coalesce(nullif(trim(p_payment_method), ''), v_transaction.payment_method),
      v_transaction.reference_number, v_transaction.notes, p_receipt_path
    )
    returning id into v_result_id;
  end if;

  if p_idempotency_key is not null then
    update public.payment_idempotency_keys
       set result_transaction_id = v_result_id
     where idempotency_key = p_idempotency_key;
  end if;

  select * into v_transaction from public.transactions where id = v_result_id;
  return v_transaction;
end;
$function$;

-- Unused today (the app always sends a date), but the same UTC trap if it ever is.
alter table public.transactions alter column transaction_date set default ((now() at time zone 'Asia/Kolkata')::date);
