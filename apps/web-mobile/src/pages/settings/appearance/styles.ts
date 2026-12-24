import styled from "@emotion/styled";

export const PageWrap = styled.div`
  padding: 12px 16px 32px;
`;

export const BackBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  padding: 8px 0;
  margin-bottom: 8px;
  cursor: pointer;
  font-family: RockfordSansMedium;
  font-size: 0.9rem;
  color: var(--color-text-muted);
`;

export const Header = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 20px;
`;

export const Title = styled.h1`
  font-family: RockfordSansMedium;
  font-size: 1.4rem;
  color: var(--color-text);
  margin: 0;
`;

export const Subtitle = styled.p`
  font-family: RockfordSansRegular;
  font-size: 0.85rem;
  color: var(--color-text-muted);
  margin: 0;
`;
